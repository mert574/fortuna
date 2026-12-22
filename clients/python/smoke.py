"""Run by the server tests. Usage: smoke.py <fortuna address>"""
import sys

from fortuna import Client, FortunaError

client = Client(sys.argv[1], token="secret")
balance = 1000


def play(request_id):
    global balance
    bets = {"p1": 100}
    stakes = client.quote_start("dice", bets, "EUR", "main", {"rollUnder": 25})
    assert stakes == {"p1": 100}, stakes
    balance -= stakes["p1"]
    try:
        round_ = client.start("dice", request_id, bets, stakes, "EUR", "main", {"rollUnder": 25})
    except FortunaError:
        balance += stakes["p1"]
        raise
    for credit in round_["credits"]:
        balance += credit["amount"]
    return round_


assert [g["id"] for g in client.games()] == ["dice"]
round_ = play("py-1")
assert round_["status"] == "ended", round_

try:
    client.start("dice", "py-bad", {"p1": 100}, {"p1": 1}, "EUR", "main", {"rollUnder": 25})
    raise SystemExit("a wrong stake must be refused")
except FortunaError as error:
    assert error.code == "wrong-stake", error.code

client.pause_game("dice", "python", "smoke test")
try:
    play("py-2")
    raise SystemExit("a paused game must refuse rounds")
except FortunaError as error:
    assert error.code == "paused", error.code
client.resume_game("dice", "python", "done")

stats = client.stats()
assert stats["modes"][0]["rounds"] == 1, stats
assert [entry["action"] for entry in client.controls()["log"]] == ["pause", "resume"]
print("ok")
