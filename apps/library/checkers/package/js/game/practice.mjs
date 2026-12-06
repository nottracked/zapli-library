// Practice positions, made by dev/make-practice.mjs from games the computer played against itself: in each, the side
// to move wins `goal` pieces within `depth` moves (both sides counted) with exactly one first move, `key`; `line` is
// a winning line against the best defence. Rows from the top: "." empty, "w"/"W" a light man/king, "b"/"B" a dark
// man/king. dev/check-ai.mjs proves every one again.

export const PRACTICE = [
  {
    "rules": "english",
    "side": -1,
    "goal": 3,
    "depth": 7,
    "key": "9-14",
    "line": [
      "9-14",
      "19-15",
      "11x18x27",
      "24-19",
      "14x21"
    ],
    "board": [
      ".......b",
      "..b.....",
      ".b.b.b.b",
      "w.......",
      ".w...w.w",
      "....w.w.",
      ".b......",
      "........"
    ],
    "id": 1
  },
  {
    "rules": "english",
    "side": 1,
    "goal": 3,
    "depth": 7,
    "key": "27-23",
    "line": [
      "27-23",
      "18x27",
      "25x18x9x2",
      "1-6",
      "2x9",
      "5x14",
      "32x23"
    ],
    "board": [
      ".b......",
      "b.b.....",
      "...b...b",
      "..b.b...",
      "...b.w.w",
      "w.b...w.",
      ".w...w..",
      "w.....w."
    ],
    "id": 2
  },
  {
    "rules": "english",
    "side": -1,
    "goal": 2,
    "depth": 7,
    "key": "7-10",
    "line": [
      "7-10",
      "18-14",
      "10x17x26",
      "30x23",
      "21x30"
    ],
    "board": [
      "........",
      "....b.b.",
      ".b...b.b",
      "....b.b.",
      "...w...w",
      "b.w...w.",
      ".w.....w",
      "..w....."
    ],
    "id": 3
  },
  {
    "rules": "english",
    "side": -1,
    "goal": 2,
    "depth": 7,
    "key": "11-15",
    "line": [
      "11-15",
      "21-17",
      "6-9",
      "17-14",
      "9x18x25"
    ],
    "board": [
      "...b...b",
      "..b.b...",
      "...b.b.b",
      "b.....b.",
      ".....w..",
      "w.w.w.w.",
      "...w.w.w",
      "........"
    ],
    "id": 4
  },
  {
    "rules": "english",
    "side": 1,
    "goal": 3,
    "depth": 7,
    "key": "26-22",
    "line": [
      "26-22",
      "4-8",
      "31-26",
      "5-9",
      "14x5",
      "10-14",
      "17x10x3"
    ],
    "board": [
      ".......b",
      "b...b...",
      "...b.b.b",
      "b.w...b.",
      ".w.w.w.b",
      "....w.w.",
      "...w.w..",
      "....w.w."
    ],
    "id": 5
  },
  {
    "rules": "english",
    "side": -1,
    "goal": 2,
    "depth": 7,
    "key": "32-27",
    "line": [
      "32-27",
      "15-11",
      "7x16x23"
    ],
    "board": [
      "........",
      "b.b.b.b.",
      ".b.b...b",
      "w...w...",
      ".w...w..",
      "w.w.....",
      "........",
      "..w...B."
    ],
    "id": 6
  },
  {
    "rules": "dama",
    "side": 1,
    "goal": 2,
    "depth": 7,
    "key": "f2-e3",
    "line": [
      "f2-e3",
      "b8-a7",
      "f4-g5",
      "c5-d4",
      "e3xc5xe7"
    ],
    "board": [
      ".b......",
      "........",
      ".b.b.b..",
      "b.b.b...",
      ".b...w.w",
      "w.w...w.",
      ".w.w.w..",
      "........"
    ],
    "id": 7
  },
  {
    "rules": "dama",
    "side": -1,
    "goal": 2,
    "depth": 7,
    "key": "b6-a5",
    "line": [
      "b6-a5",
      "h6-g7",
      "h8xf6",
      "e3-f4",
      "e5xg3"
    ],
    "board": [
      ".......b",
      "........",
      ".b.....w",
      "..b.b...",
      "........",
      "w...w...",
      "........",
      "w......."
    ],
    "id": 8
  },
  {
    "rules": "dama",
    "side": 1,
    "goal": 2,
    "depth": 7,
    "key": "e3-f4",
    "line": [
      "e3-f4",
      "c1xe3xg5",
      "h6xf4xd6xa3",
      "d8-c7",
      "a3xf8"
    ],
    "board": [
      "...b...b",
      "b...b...",
      ".....b.W",
      "b.b.b...",
      ".......w",
      "....w.w.",
      "...w.w.w",
      "w.B...w."
    ],
    "id": 9
  },
  {
    "rules": "dama",
    "side": -1,
    "goal": 2,
    "depth": 7,
    "key": "f6-e5",
    "line": [
      "f6-e5",
      "d4xf6",
      "b6xd4xb2",
      "f6-e7",
      "f8xd6"
    ],
    "board": [
      ".....b.b",
      "b.b...b.",
      ".b...b.b",
      "w.w.....",
      "...w....",
      "..w.w...",
      "...w.w..",
      "....w.w."
    ],
    "id": 10
  },
  {
    "rules": "dama",
    "side": -1,
    "goal": 2,
    "depth": 7,
    "key": "e5-d4",
    "line": [
      "e5-d4",
      "c3xe5",
      "a5xc3xe1",
      "g3-h4",
      "e1xg3",
      "h2xf4",
      "c7xa5",
      "e5xc7",
      "d8xb6"
    ],
    "board": [
      "...b.b.b",
      "..b.b.b.",
      ".w.b...b",
      "b...b...",
      ".w......",
      "..w...w.",
      ".w.w.w.w",
      "w.w...w."
    ],
    "id": 11
  },
  {
    "rules": "dama",
    "side": 1,
    "goal": 2,
    "depth": 7,
    "key": "g3-f4",
    "line": [
      "g3-f4",
      "e5xg3",
      "h2xf4xh6",
      "c7-d6",
      "a5xc7"
    ],
    "board": [
      "........",
      "..b.....",
      ".b......",
      "w.b.b.b.",
      "........",
      "w...w.w.",
      ".......w",
      "........"
    ],
    "id": 12
  },
  {
    "rules": "international",
    "side": 1,
    "goal": 2,
    "depth": 5,
    "key": "33-29",
    "line": [
      "33-29",
      "24x33",
      "39x28x19x10"
    ],
    "board": [
      "..........",
      "b.b...b...",
      "...b...b..",
      "b...b.....",
      ".....b.b.w",
      "..........",
      ".w...w.w..",
      "......w.w.",
      ".......w..",
      "w...w....."
    ],
    "id": 13
  },
  {
    "rules": "international",
    "side": -1,
    "goal": 2,
    "depth": 5,
    "key": "22-28",
    "line": [
      "22-28",
      "33x22",
      "17x28x37x46"
    ],
    "board": [
      "...b.....b",
      "b.....b...",
      ".b.....b..",
      "..b.......",
      "...b.w.b..",
      "........b.",
      "...w.w...w",
      "w.....w.w.",
      ".w...w.w..",
      "........w."
    ],
    "id": 14
  },
  {
    "rules": "international",
    "side": -1,
    "goal": 2,
    "depth": 5,
    "key": "24-30",
    "line": [
      "24-30",
      "35x24",
      "19x30x39x28",
      "32x23",
      "18x29"
    ],
    "board": [
      "...b...b.b",
      "b.b.b...b.",
      ".b.b.b....",
      "b.b.b.b...",
      ".b.....b.b",
      "w.w.......",
      ".w.w.w.w.w",
      "..w.w.....",
      ".w...w.w.w",
      "w.w...w.w."
    ],
    "id": 15
  },
  {
    "rules": "international",
    "side": 1,
    "goal": 2,
    "depth": 5,
    "key": "27-21",
    "line": [
      "27-21",
      "16x27",
      "31x22x33x44"
    ],
    "board": [
      ".b........",
      "b.........",
      ".b.......b",
      "b.b.......",
      "..........",
      "b.w.b.....",
      ".w........",
      "w.w.w.b.w.",
      ".w.......w",
      "w........."
    ],
    "id": 16
  },
  {
    "rules": "international",
    "side": -1,
    "goal": 2,
    "depth": 5,
    "key": "17-21",
    "line": [
      "17-21",
      "30-24",
      "21x32x43x34",
      "24x15x4",
      "36x27"
    ],
    "board": [
      "..........",
      "........b.",
      ".......b..",
      "b.b.b...b.",
      "...b.b...w",
      "..w.....w.",
      ".w...w...w",
      "b...w.w...",
      ".w........",
      "..w......."
    ],
    "id": 17
  },
  {
    "rules": "international",
    "side": -1,
    "goal": 2,
    "depth": 5,
    "key": "7-11",
    "line": [
      "7-11",
      "32x23",
      "17-21",
      "26x17",
      "11x22x31x42x33"
    ],
    "board": [
      ".b.b.b.b.b",
      "b.b.b.b...",
      "...b...b..",
      "b.b.......",
      "..........",
      "w.w.b.....",
      "...w......",
      "..w.w...w.",
      ".w.....w.w",
      "w...w.w.w."
    ],
    "id": 18
  }
];
