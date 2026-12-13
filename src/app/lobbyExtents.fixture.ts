// Test data for the boss select tests (lobby.test.ts, ring.test.ts): every registered boss's lobby npc size and
// posed extent, measured from the cache. A new boss fails lobby.test.ts until it is listed here.

import type { LobbyExtent } from './lobby';

/** Lobby npc size in tiles (cache, each boss's data.ts). */
export const SIZE: Readonly<Record<number, number>> = {
  7706: 7, 3127: 5, 16674: 3, 12821: 5, 8340: 5, 8374: 7, 7554: 5, 12191: 7, 12214: 7, 12204: 3, 12223: 2, 14176: 5, 11762: 5,
  16652: 3, 16659: 5, 12812: 3, 9416: 5, 9036: 5, 2042: 5, 8615: 6, 13668: 7, 2215: 4, 7222: 3, 14707: 5, 15742: 5, 16305: 3, 2668: 1,
  11730: 9, 8061: 7, 5862: 5, 3162: 5, 963: 5, 8713: 5, 13685: 3, 14009: 7, 16640: 4, 16665: 5, 16684: 3,
  7542: 4, 7566: 5, 7527: 3, 7563: 5, 7530: 5, 7604: 2, 7573: 3, 7569: 2, 8360: 6, 8359: 5, 8355: 4, 8388: 5, 11790: 3, 11778: 5,
  11719: 5, 11278: 3, 2205: 2, 3129: 5, 239: 5, 2267: 3, 5779: 3, 7286: 5, 7144: 2, 1673: 1, 7416: 2, 8195: 3, 8583: 3, 7806: 1,
  14860: 4, 15626: 3,
  5890: 6, 319: 5, 7851: 4, 494: 4, 12077: 5, 12596: 3, 499: 4, 13599: 3, 6609: 5, 6610: 4, 6611: 3, 2054: 3, 6615: 5, 6619: 1,
  6618: 1, 9049: 5, 9425: 5, 16667: 3, 16643: 2, 9022: 5, 8633: 5, 14779: 5, 11246: 5, 16212: 3, 7858: 3,
  // Moons of Peril: 13011's def is size 1 with no stand seq; she stands on the wire id's 5 and 10999 (lobbyStand).
  13011: 5,
  16204: 2,
};

/**
 * The same npcs posed (render standingExtent over cache 2746: up to 40 frames of the stand seq, drawn faces only,
 * at the def's widthScale / heightScale; the Olm with its head loc 29881 on its anim, half a tile north of the
 * npc's centre; Moons 13011 on stand 10999): bounding cylinder about the footprint centre, radius and top, units.
 */
export const EXTENT: Readonly<Record<number, LobbyExtent>> = {
  8340: { radius: 332, top: 607 }, 8374: { radius: 459, top: 556 }, 7554: { radius: 604, top: 705 }, 11762: { radius: 237, top: 523 },
  11730: { radius: 578, top: 453 }, 16652: { radius: 219, top: 287 }, 16674: { radius: 189, top: 324 }, 16659: { radius: 258, top: 752 },
  12204: { radius: 221, top: 495 }, 12223: { radius: 141, top: 236 }, 12191: { radius: 634, top: 928 }, 12214: { radius: 451, top: 531 },
  3127: { radius: 330, top: 530 }, 7706: { radius: 451, top: 595 }, 12812: { radius: 187, top: 496 }, 12821: { radius: 433, top: 786 },
  13668: { radius: 499, top: 375 }, 8615: { radius: 372, top: 544 }, 2042: { radius: 388, top: 513 }, 8061: { radius: 591, top: 439 },
  2215: { radius: 215, top: 458 }, 9416: { radius: 333, top: 725 }, 9036: { radius: 441, top: 339 }, 14176: { radius: 475, top: 719 },
  14707: { radius: 285, top: 293 }, 7222: { radius: 244, top: 331 }, 15742: { radius: 385, top: 425 }, 16305: { radius: 127, top: 446 },
  2668: { radius: 81, top: 212 }, 5862: { radius: 327, top: 464 }, 3162: { radius: 599, top: 1041 }, 963: { radius: 294, top: 303 },
  8713: { radius: 310, top: 358 }, 13685: { radius: 160, top: 589 }, 14009: { radius: 771, top: 836 }, 16640: { radius: 253, top: 539 },
  16665: { radius: 453, top: 611 }, 16684: { radius: 359, top: 743 },
  7542: { radius: 282, top: 682 }, 7566: { radius: 391, top: 741 }, 7527: { radius: 213, top: 334 }, 7563: { radius: 334, top: 258 },
  7530: { radius: 389, top: 894 }, 7604: { radius: 110, top: 386 }, 7573: { radius: 261, top: 531 }, 7569: { radius: 60, top: 228 },
  8360: { radius: 269, top: 722 }, 8359: { radius: 297, top: 794 }, 8355: { radius: 295, top: 695 }, 8388: { radius: 339, top: 780 },
  11790: { radius: 305, top: 474 }, 11778: { radius: 278, top: 407 }, 11719: { radius: 367, top: 665 }, 11278: { radius: 154, top: 314 },
  2205: { radius: 137, top: 260 }, 3129: { radius: 396, top: 593 }, 239: { radius: 327, top: 264 }, 2267: { radius: 244, top: 384 },
  5779: { radius: 216, top: 150 }, 7286: { radius: 389, top: 727 }, 7144: { radius: 156, top: 182 }, 1673: { radius: 62, top: 254 },
  7416: { radius: 158, top: 474 }, 8195: { radius: 235, top: 380 }, 8583: { radius: 197, top: 757 }, 7806: { radius: 59, top: 222 },
  14860: { radius: 228, top: 328 }, 15626: { radius: 220, top: 271 },
  5890: { radius: 457, top: 538 }, 319: { radius: 364, top: 537 }, 7851: { radius: 296, top: 603 }, 494: { radius: 473, top: 488 },
  12077: { radius: 339, top: 395 }, 12596: { radius: 223, top: 595 }, 499: { radius: 190, top: 423 }, 13599: { radius: 183, top: 641 },
  6609: { radius: 342, top: 273 }, 6610: { radius: 307, top: 557 }, 6611: { radius: 204, top: 418 }, 2054: { radius: 235, top: 443 },
  6615: { radius: 348, top: 341 }, 6619: { radius: 118, top: 217 }, 6618: { radius: 62, top: 222 }, 9049: { radius: 302, top: 683 },
  9425: { radius: 333, top: 725 }, 16667: { radius: 96, top: 360 }, 16643: { radius: 69, top: 304 }, 9022: { radius: 441, top: 339 },
  8633: { radius: 372, top: 526 }, 14779: { radius: 402, top: 546 }, 11246: { radius: 559, top: 519 }, 16212: { radius: 180, top: 294 },
  7858: { radius: 241, top: 332 }, 13011: { radius: 225, top: 707 },
  16204: { radius: 161, top: 286 },
};
