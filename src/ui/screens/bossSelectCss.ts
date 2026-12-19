// Boss select screen styles (bossSelect.ts): the colours and buttons of the app's menus (dom.ts), warm gold on
// near-black; no gradients, glows or accent stripes; every control always visible.
// The hero is in the game's pixel fonts (RuneStar, CC0, src/ui/fonts/), crisp only at their design sizes (16px for
// Plain / Bold 12, 32px for Quill), never smoothed or given a synthetic bold or small caps. Every hero line is one
// line of a fixed height (long text ends in an ellipsis), so the buttons under it sit in the same place for every
// boss; the two counter lines are reserved only in a build that counts (`.counted`).

import plain from '../fonts/RuneScape-Plain-12.ttf?inline';
import bold from '../fonts/RuneScape-Bold-12.ttf?inline';
import quill from '../fonts/RuneScape-Quill.ttf?inline';

export const SELECT_CSS = `
@font-face { font-family: 'RS Plain 12'; src: url(${plain}) format('truetype'); }
@font-face { font-family: 'RS Bold 12'; src: url(${bold}) format('truetype'); }
@font-face { font-family: 'RS Quill'; src: url(${quill}) format('truetype'); }
.rl-sel { position: absolute; inset: 0; }
.rl-sel-hero { position: absolute; pointer-events: auto; font: 16px/16px 'RS Plain 12', sans-serif; text-shadow: 1px 1px 0 #000;
  -webkit-font-smoothing: none; -moz-osx-font-smoothing: grayscale; font-smooth: never; font-synthesis: none; font-kerning: none; }
.rl-sel-hero .texts { display: grid; }
.rl-sel-hero .text { grid-area: 1 / 1; opacity: 0; transition: opacity .22s ease; pointer-events: none; }
.rl-sel-hero .text.on { opacity: 1; }
.rl-sel-hero .text > div, .rl-sel-hero .name { height: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rl-sel-hero .kicker { font-family: 'RS Bold 12', sans-serif; color: var(--gold); }
.rl-sel-hero .text > .name { margin: 8px 0 6px; height: 32px; font: normal 32px/32px 'RS Quill', serif; color: #ecd6a6;
  text-shadow: 2px 2px 0 #000; }
.rl-sel-hero .detail { color: var(--dim); }
.rl-sel-hero .text > .count { display: none; color: var(--dim); }
.rl-sel-hero.counted .text > .count { display: block; margin-top: 4px; }
.rl-sel-hero.counted .text > .count + .count { margin-top: 2px; }
.rl-sel-hero .actions { display: flex; gap: 8px; margin-top: 18px; }
.rl-ui .rl-sel-hero button.big { padding: 8px 18px; font: 16px/16px 'RS Bold 12', sans-serif; text-shadow: 1px 1px 0 #000; }
.rl-ui button.rl-sel-chev { position: absolute; pointer-events: auto; padding: 0; background: rgba(11, 9, 7, .55); border: 1px solid #4a3d2b; border-radius: 6px; }
.rl-ui button.rl-sel-chev:hover { border-color: var(--gold); }
.rl-ui button.rl-sel-chev::before { content: ''; position: absolute; left: 50%; top: 50%; width: 10px; height: 10px;
  border: solid var(--text); border-width: 0 0 2px 2px; }
.rl-ui button.rl-sel-chev.prev::before { transform: translate(-30%, -50%) rotate(45deg); }
.rl-ui button.rl-sel-chev.next::before { transform: translate(-70%, -50%) rotate(-135deg); }
.rl-sel-dock { position: absolute; left: 0; right: 0; bottom: 0; pointer-events: auto; background: #0b0907; border-top: 1px solid #2a231b; }
.rl-sel-group { position: absolute; font-size: 10px; letter-spacing: .2em; text-transform: uppercase; color: var(--dim);
  white-space: nowrap; line-height: 14px; }
.rl-ui button.rl-sel-card { position: absolute; padding: 0; border: 1px solid #4a3d2b; border-radius: 6px; background: #000; overflow: hidden; }
.rl-ui button.rl-sel-card:hover { border-color: var(--gold); }
.rl-ui button.rl-sel-card.on { border-color: #f0d9a8; outline: 1px solid #f0d9a8; }
.rl-ui button.rl-sel-card:focus-visible { outline: 2px solid var(--gold); outline-offset: 2px; }
.rl-ui button.rl-sel-card.on:focus-visible { outline: 2px solid #f0d9a8; }
.rl-sel-card .portrait { display: block; width: 100%; height: 100%; }
.rl-ui button.rl-sel-card.unfinished { border-style: dashed; }
`;
