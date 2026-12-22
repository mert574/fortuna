"""Plays rounds against a running Fortuna server so the dashboard has live numbers.

    pnpm server
    python demo.py [rounds]
"""
import sys
import time

from fortuna import Client

if __name__ == "__main__":
    rounds = int(sys.argv[1]) if len(sys.argv) > 1 else 500
    client = Client("127.0.0.1:50051")
    stamp = int(time.time())
    bets = {"alice": 100}
    for index in range(rounds):
        stakes = client.quote_start("dice", bets, "EUR", "main", {"rollUnder": 25})
        client.start("dice", f"demo-{stamp}-{index}", bets, stakes, "EUR", "main", {"rollUnder": 25})
    print(client.stats())
