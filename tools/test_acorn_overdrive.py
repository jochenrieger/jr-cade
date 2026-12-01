#!/usr/bin/env python3
"""Build and exercise Acorn Overdrive broadcast, skating, tail moves, Brandungsbar, and sound."""
from browser_harness import run_skate_suites

SUITES = [
    ('check-audio.js', 'allPass'),
    ('check-rider.js', 'allPass'),
    ('check-tail.js', 'allPass'),
    ('check-practice.js', 'allPass'),
    ('check-beach-bar.js', 'allPass'),
    ('check-controls.js', 'allPass'),
    ('check-skating.js', 'checks'),
    ('check-bails.js', 'ok'),
    ('check-repertoire.js', 'allPass'),
]

if __name__ == '__main__':
    run_skate_suites('acorn-overdrive', 'Acorn Overdrive', SUITES)
