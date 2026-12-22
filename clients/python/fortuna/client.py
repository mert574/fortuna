import json

import grpc

from . import _proto

pb, services = _proto.load()


class FortunaError(Exception):
    """A call was refused. `code` is the Fortuna error, for example "paused" or "debit-rejected"."""

    def __init__(self, code, message):
        super().__init__(message)
        self.code = code
        self.status = None


def _call(method, *args, **kwargs):
    try:
        return method(*args, **kwargs)
    except grpc.RpcError as error:
        failure = FortunaError(error.details() or "", error.details() or str(error))
        failure.status = error.code()
        raise failure from None


def _round(view):
    return {
        "round_id": view.round_id,
        "revision": view.revision,
        "status": view.status,
        "public": json.loads(view.public_json),
        "private": json.loads(view.private_json),
        "events": [
            {"name": event.name, "data": json.loads(event.data_json), "to": event.to or None}
            for event in view.events
        ],
        "payouts": {player: int(amount) for player, amount in view.payouts.items()},
        "credits": [
            {
                "tx_id": credit.tx_id,
                "player": credit.player,
                "amount": int(credit.amount),
                "currency": credit.currency,
            }
            for credit in view.credits
        ],
        "proof": dict(view.proof),
    }


def _entry(entry):
    return {
        "time": entry.time,
        "action": entry.action,
        "scope": pb.Scope.Name(entry.scope).lower(),
        "target": entry.target,
        "actor": entry.actor,
        "reason": entry.reason,
    }


class Client:
    """Amounts are integers in the smallest unit of the currency.

    Fortuna never moves money. Take each stake from the player first (quote_start and quote_act
    say how much), report it in `staked`, then pay the `credits` of the reply. Repeating a
    request_id returns the same credits, and a credit's tx_id never changes, so skip the ones
    you have already paid.
    """

    def __init__(self, address, token=None):
        self._channel = grpc.insecure_channel(address)
        self._stub = services.FortunaStub(self._channel)
        self._metadata = (("authorization", token),) if token else ()

    def close(self):
        self._channel.close()

    def _rpc(self, name, request):
        return _call(getattr(self._stub, name), request, metadata=self._metadata)

    def games(self):
        reply = self._rpc("ListGames", pb.Empty())
        return [{"id": g.id, "version": g.version, "modes": list(g.modes)} for g in reply.games]

    def quote_start(self, game_id, bets, currency, mode="", input=None):
        """The stake to take from each player before `start`."""
        request = pb.QuoteStartRequest(
            game_id=game_id,
            currency=currency,
            bets={player: str(amount) for player, amount in bets.items()},
            mode=mode,
            input_json="" if input is None else json.dumps(input),
        )
        return {player: int(amount) for player, amount in self._rpc("QuoteStart", request).stakes.items()}

    def quote_act(self, round_id, player, action, input=None):
        """The extra stake to take from the player before `act`."""
        request = pb.QuoteActRequest(
            round_id=round_id,
            player=player,
            action=action,
            input_json="" if input is None else json.dumps(input),
        )
        return int(self._rpc("QuoteAct", request).stake)

    def start(self, game_id, request_id, bets, staked, currency, mode="", input=None):
        request = pb.StartRequest(
            game_id=game_id,
            request_id=request_id,
            currency=currency,
            bets={player: str(amount) for player, amount in bets.items()},
            staked={player: str(amount) for player, amount in staked.items()},
            mode=mode,
            input_json="" if input is None else json.dumps(input),
        )
        return _round(self._rpc("Start", request))

    def act(self, round_id, request_id, player, action, staked=0, input=None):
        request = pb.ActRequest(
            round_id=round_id,
            request_id=request_id,
            player=player,
            action=action,
            staked=str(staked),
            input_json="" if input is None else json.dumps(input),
        )
        return _round(self._rpc("Act", request))

    def view(self, round_id, player):
        return _round(self._rpc("View", pb.ViewRequest(round_id=round_id, player=player)))

    def commitment(self, player):
        reply = self._rpc("Commitment", pb.PlayerRequest(player=player))
        return {
            "server_seed_hash": reply.server_seed_hash,
            "next_server_seed_hash": reply.next_server_seed_hash,
            "client_seed": reply.client_seed,
            "nonce": reply.nonce,
        }

    def rotate_seed(self, player, client_seed):
        reply = self._rpc("RotateSeed", pb.RotateRequest(player=player, client_seed=client_seed))
        return {"revealed_server_seed": reply.revealed_server_seed, "next_server_seed_hash": reply.next.server_seed_hash}

    def pause_game(self, game_id, actor, reason):
        return self._pause("Pause", pb.GAME, game_id, actor, reason)

    def resume_game(self, game_id, actor, reason):
        return self._pause("Resume", pb.GAME, game_id, actor, reason)

    def pause_player(self, player, actor, reason):
        return self._pause("Pause", pb.PLAYER, player, actor, reason)

    def resume_player(self, player, actor, reason):
        return self._pause("Resume", pb.PLAYER, player, actor, reason)

    def _pause(self, name, scope, target, actor, reason):
        request = pb.PauseRequest(scope=scope, target=target, actor=actor, reason=reason)
        return _entry(self._rpc(name, request))

    def controls(self):
        reply = self._rpc("Controls", pb.Empty())
        return {"paused": [_entry(e) for e in reply.paused], "log": [_entry(e) for e in reply.log]}

    def stats(self):
        reply = self._rpc("Stats", pb.Empty())
        return {
            "since": reply.since,
            "open_rounds": reply.open_rounds,
            "modes": [
                {
                    "game_id": m.game_id,
                    "mode": m.mode,
                    "currency": m.currency,
                    "rounds": m.rounds,
                    "staked": int(m.staked),
                    "paid": int(m.paid),
                    "rtp": m.rtp,
                    "hit_rate": m.hit_rate,
                    "window_rtp": m.window_rtp,
                    "expected_rtp": m.expected_rtp,
                    "tags": {t.name: {"rounds": t.rounds, "paid": int(t.paid)} for t in m.tags},
                }
                for m in reply.modes
            ],
        }

    def watch(self):
        """Yields alerts as they happen. Stop by breaking out of the loop."""
        for alert in _call(self._stub.Watch, pb.Empty(), metadata=self._metadata):
            yield {
                "time": alert.time,
                "kind": alert.kind,
                "game_id": alert.game_id,
                "mode": alert.mode,
                "message": alert.message,
            }
