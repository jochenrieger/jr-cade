#!/usr/bin/env python3
"""Build and exercise Heusi Rollerskate: sound, controls, skating, bails, hall of fame, repertoire, characters, autoplay."""
from browser_harness import run_shop_autoplay_checks, run_skate_suites

SUITES = [
    ('check-audio.js', 'allPass'),
    ('check-controls.js', 'allPass'),
    ('check-skating.js', 'checks'),
    ('check-bails.js', 'ok'),
    ('check-hall-of-fame.js', 'allPass'),
    ('check-repertoire.js', 'allPass'),
    ('check-character.js', 'allPass'),
]
TRACKS = [['NEON ÜBER BETON', 128], ['KOPFSTEIN & KRAWALL', 118], ['FEIERABEND AUF ROLLEN', 112]]

if __name__ == '__main__':
    run_skate_suites('heusi-rollerskate', 'Heusi Rollerskate', SUITES)
    run_shop_autoplay_checks('heusi-rollerskate', TRACKS)
