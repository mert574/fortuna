"""Plays dice from Python. Start Fortuna first:

    pnpm server

then run: python example.py

Fortuna never moves money. This script takes the stake from a balance it keeps itself and pays
the credits it gets back. A real backend does the same against its own database.
"""
from fortuna import Client

balances = {"alice": 10_000}
paid = set()


def pay(credits):
    for credit in credits:
        if credit["tx_id"] not in paid:
            paid.add(credit["tx_id"])
            balances[credit["player"]] += credit["amount"]


if __name__ == "__main__":
    client = Client("127.0.0.1:50051")
    bets = {"alice": 100}
    stakes = client.quote_start("dice", bets, "EUR", "main", {"rollUnder": 25})
    for player, amount in stakes.items():
        balances[player] -= amount
    round_ = client.start("dice", "example-1", bets, stakes, "EUR", "main", {"rollUnder": 25})
    pay(round_["credits"])
    print(round_["public"], round_["payouts"], balances)
    print(client.stats())
