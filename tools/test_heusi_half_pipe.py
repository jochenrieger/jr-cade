#!/usr/bin/env python3
"""Build and exercise Heusi Skateboard: sound, controls, skating, bails, hall of fame, and shop autoplay."""
from browser_harness import run_shop_autoplay_checks, run_skate_suites

SUITES = [
    ('check-audio.js', 'allPass'),
    ('check-controls.js', 'allPass'),
    ('check-skating.js', 'checks'),
    ('check-bails.js', 'ok'),
    ('check-hall-of-fame.js', 'allPass'),
]

if __name__ == '__main__':
    run_skate_suites('heusi-half-pipe', 'Heusi Skateboard', SUITES)
    run_shop_autoplay_checks('heusi-half-pipe')
