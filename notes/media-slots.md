# Drop-in media for Enjoy the Island Passport

The **canonical slot list** lives at `games/island-passport/assets/media-slots.json` (owned with the game). This note is for studio operators and agents.

## How drop-in works

1. Generate or record media with the Homie plugin’s **art**, **music**, **sound**, and **video** skills (or drop files in the paths listed in `media-slots.json`).
2. Register audio in `music/manifest.json` and video in `videos/manifest.json` when you want studio pages and deploy bundling (`node_modules/@homie-rocks/studio/media/MEDIA.md`).
3. Run `npm run build` so `site/dist` picks up new public assets and manifest entries.
4. Do **not** block passport API or shop work on media; placeholders and CC0 starters are fine until slots are filled.

## Passport-specific audio

- UI and stamp SFX: `music/island-passport/sfx/` (see manifest slug `island-passport-sfx`).
- Coast ambience loop: `music/island-passport/` entry `island-ambience` when a loop exists.
- Reuse or replace synthesized sets from `music/island-crew/sfx/` as a temporary stand-in.

## Shop and world (worker)

Passport gameplay data is **not** in media slots: live world comes from `WORLD_URL` default `https://www.enjoyvancouverisland.com/api/public/world` with fallback `site/public/data/world.json`. Sponsorship SKUs are in `shop.json`; paid grants run via `functions/sponsor-grant.ts` → `/api/custom/sponsor-grant`.