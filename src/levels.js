/**
 * LUMEN — the twelve plates of the campaign.
 *
 * Board legend
 *   .  empty sky            #  eclipse pillar (blocks light)
 *   /  fixed / mirror       \  fixed \ mirror
 *   r  rotatable mirror starting /     R  rotatable mirror starting \
 *   s  fixed prism starting /          S  fixed prism starting \
 *   p  rotatable prism starting /      P  rotatable prism starting \
 *   a  amber glass          c  cyan glass          v  violet glass
 *   1-9 star seals, coloured by targets[n-1].color
 *   o/O and q/Q paired star wells
 *
 * Every plate has been exhaustively checked: exactly one orientation of the
 * rotatable instruments lights every seal, and "par" is the true minimum number
 * of turns from the starting arrangement.
 */
export const LEVELS = [
  {
    "id": "first-light",
    "numeral": "I",
    "title": "First Light",
    "constellation": "Lyra",
    "difficulty": "Initiate",
    "width": 9,
    "height": 6,
    "board": [
      ".........",
      "..R...\\..",
      ".........",
      "...../...",
      "..R...1..",
      ".#......."
    ],
    "sources": [
      {
        "x": -1,
        "y": 4,
        "dir": 1
      }
    ],
    "targets": [
      {
        "color": "white"
      }
    ],
    "epigraph": "Every instrument wakes in the same order: a borrowed spark, then a sky of its own.",
    "notes": [
      "Click a brass-ringed mirror to turn it.",
      "Mirrors bend starlight by one right angle."
    ],
    "completion": "Vega opens its eye. Somewhere above the dome, a single note of light returns.",
    "par": 2,
    "solution": 3,
    "rotatables": 2
  },
  {
    "id": "split-path",
    "numeral": "II",
    "title": "The Split Path",
    "constellation": "Gemini",
    "difficulty": "Initiate",
    "width": 9,
    "height": 6,
    "board": [
      ".........",
      ".P.....r.",
      ".R.......",
      ".......1.",
      "....\\....",
      ".....#..."
    ],
    "sources": [
      {
        "x": -1,
        "y": 2,
        "dir": 1
      }
    ],
    "targets": [
      {
        "color": "white"
      }
    ],
    "epigraph": "One ray is never only one ray. At the crystal it remembers both of its futures.",
    "notes": [
      "A prism lets one ray continue straight and bends a twin aside.",
      "Prisms ringed in brass can be turned too."
    ],
    "completion": "The twins answer as one. Light has learned to take two roads at once.",
    "par": 3,
    "solution": 7,
    "rotatables": 3
  },
  {
    "id": "amber-meridian",
    "numeral": "III",
    "title": "Amber Meridian",
    "constellation": "Auriga",
    "difficulty": "Initiate",
    "width": 10,
    "height": 7,
    "board": [
      "........./",
      ".R..r.....",
      "..........",
      "..r.R.....",
      ".a......\\.",
      ".R........",
      "..1.....#."
    ],
    "sources": [
      {
        "x": -1,
        "y": 5,
        "dir": 1
      }
    ],
    "targets": [
      {
        "color": "amber"
      }
    ],
    "epigraph": "Glass remembers the colour it was taught. The final filter is always the last one.",
    "notes": [
      "Coloured glass tints every ray that passes through it.",
      "A star seal absorbs any ray, but wakes only to its own colour."
    ],
    "completion": "Capella burns amber. The glass remembers a colour it was never taught.",
    "par": 4,
    "solution": 27,
    "rotatables": 5
  },
  {
    "id": "twin-foci",
    "numeral": "IV",
    "title": "Twin Foci",
    "constellation": "Orion",
    "difficulty": "Adept",
    "width": 11,
    "height": 8,
    "board": [
      "...........",
      "r.p...p.r..",
      ".../.......",
      "...R../....",
      "......./...",
      "..a.#.R.R..",
      ".#3c.......",
      "...2..1...."
    ],
    "sources": [
      {
        "x": 0,
        "y": -1,
        "dir": 2
      }
    ],
    "targets": [
      {
        "color": "white",
        "name": "Starlight Seal"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      },
      {
        "color": "amber",
        "name": "Solar Seal"
      }
    ],
    "epigraph": "Two hearts of light, one apparatus. Bend the ray where it must go, and let it go where it must bend.",
    "notes": [
      "Brass rings mark the instruments you may turn.",
      "A prism keeps one ray straight and sends a twin aside — both futures matter."
    ],
    "completion": "Orion’s shoulders catch. Two foci, one apparatus, and the hunter stands upright again.",
    "par": 7,
    "solution": 127,
    "rotatables": 7
  },
  {
    "id": "violet-hour",
    "numeral": "V",
    "title": "Violet Hour",
    "constellation": "Cassiopeia",
    "difficulty": "Adept",
    "width": 12,
    "height": 8,
    "board": [
      "............",
      ".R.r..1../..",
      "..../.a.....",
      "...3R.p.....",
      ".r.r.#......",
      "....r.v2....",
      "............",
      "...P../..#.."
    ],
    "sources": [
      {
        "x": -1,
        "y": 7,
        "dir": 1
      }
    ],
    "targets": [
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "violet",
        "name": "Nebular Seal"
      },
      {
        "color": "white",
        "name": "Starlight Seal"
      }
    ],
    "epigraph": "At dusk the glass turns violet. What was one colour becomes a question with three answers.",
    "notes": [
      "Coloured glass overwrites the colour of every ray that crosses it.",
      "A seal of the wrong colour drinks the light and stays dark."
    ],
    "completion": "The W of Cassiopeia glows violet. Dusk has found its place among the stars.",
    "par": 8,
    "solution": 255,
    "rotatables": 8
  },
  {
    "id": "silent-gate",
    "numeral": "VI",
    "title": "The Silent Gate",
    "constellation": "Draco",
    "difficulty": "Adept",
    "width": 12,
    "height": 9,
    "board": [
      "............",
      "..4..R...3..",
      "R.c.r.....\\.",
      "............",
      "P.P..P..r...",
      ".1a.Rq...\\..",
      "Q.....#.r.r.",
      ".......#..v.",
      "..........2."
    ],
    "sources": [
      {
        "x": 5,
        "y": 9,
        "dir": 0
      }
    ],
    "targets": [
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "violet",
        "name": "Nebular Seal"
      },
      {
        "color": "white",
        "name": "Starlight Seal"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      }
    ],
    "epigraph": "Two wells, one breath. The ray that enters here must learn to arrive elsewhere.",
    "notes": [
      "Star wells are linked in pairs. A ray entering one leaves its twin in the same direction.",
      "A well never turns the ray. It only moves it."
    ],
    "completion": "The twin wells exhale. Draco uncoils across the northern sky.",
    "par": 10,
    "solution": 1023,
    "rotatables": 10
  },
  {
    "id": "glass-chorus",
    "numeral": "VII",
    "title": "The Glass Chorus",
    "constellation": "Delphinus",
    "difficulty": "Hard",
    "width": 13,
    "height": 9,
    "board": [
      ".............",
      "..r.p...p..r.",
      ".R...v4.....#",
      "......R..r...",
      "#..\\.........",
      ".r..P...a...#",
      "........2c.1.",
      "....r.R..3...",
      "./..........."
    ],
    "sources": [
      {
        "x": 2,
        "y": -1,
        "dir": 2
      }
    ],
    "targets": [
      {
        "color": "white",
        "name": "Starlight Seal"
      },
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      },
      {
        "color": "violet",
        "name": "Nebular Seal"
      }
    ],
    "epigraph": "Four voices, one breath. Every crystal chooses which of the ray’s futures to keep.",
    "notes": [
      "Turning a prism swaps which side its twin ray takes.",
      "Fixed mirrors and prisms are etched glass: they never turn."
    ],
    "completion": "Four voices rise from the prisms. Delphinus leaps, and the chorus holds.",
    "par": 11,
    "solution": 2047,
    "rotatables": 11
  },
  {
    "id": "broken-compass",
    "numeral": "VIII",
    "title": "The Broken Compass",
    "constellation": "Perseus",
    "difficulty": "Hard",
    "width": 13,
    "height": 9,
    "board": [
      ".............",
      ".R.a1.R.r3...",
      ".......#.v...",
      ".P.p..R.c..\\.",
      "........2....",
      ".P...4R..R.\\.",
      "....#........",
      ".R.r..R./..#.",
      "............."
    ],
    "sources": [
      {
        "x": -1,
        "y": 7,
        "dir": 1
      }
    ],
    "targets": [
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      },
      {
        "color": "violet",
        "name": "Nebular Seal"
      },
      {
        "color": "white",
        "name": "Starlight Seal"
      }
    ],
    "epigraph": "The old compass no longer points north. It points only toward the seal that is still dark.",
    "notes": [
      "A seal of the wrong colour still drinks the light.",
      "Work backwards from the darkest seal."
    ],
    "completion": "The broken compass settles. Perseus turns his gaze toward the last dark seal.",
    "par": 12,
    "solution": 4095,
    "rotatables": 12
  },
  {
    "id": "weeping-glass",
    "numeral": "IX",
    "title": "The Weeping Glass",
    "constellation": "Aquila",
    "difficulty": "Hard",
    "width": 14,
    "height": 9,
    "board": [
      "..4.#....#....",
      "..c...#.......",
      ".........../..",
      "..r.rR..P.P...",
      "/........R..v1",
      "..R...P.P.....",
      ".....r...Rc...",
      "....r.R.a.5...",
      "/.3.....2....."
    ],
    "sources": [
      {
        "x": 14,
        "y": 3,
        "dir": 3
      }
    ],
    "targets": [
      {
        "color": "violet",
        "name": "Nebular Seal"
      },
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "white",
        "name": "Starlight Seal"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      },
      {
        "color": "cyan",
        "name": "Tidal Echo"
      }
    ],
    "epigraph": "Five tears of light, each a different memory. The apparatus remembers them in glass.",
    "notes": [
      "Two seals may share one colour; either ray may wake them.",
      "Every turn changes a path another ray may already be using."
    ],
    "completion": "Aquila spreads five luminous tears. The eagle climbs the meridian.",
    "par": 13,
    "solution": 8191,
    "rotatables": 13
  },
  {
    "id": "crown-of-thorns",
    "numeral": "X",
    "title": "Crown of Thorns",
    "constellation": "Corona Borealis",
    "difficulty": "Master",
    "width": 14,
    "height": 10,
    "board": [
      ".........#....",
      "....R.r.R..r..",
      ".....R...r....",
      "...#P...R.....",
      "/.p..Rra31....",
      "..\\......q.c./",
      "Q.p.R......4..",
      "..............",
      "..rv2.........",
      "..\\#.........."
    ],
    "sources": [
      {
        "x": 9,
        "y": 10,
        "dir": 0
      }
    ],
    "targets": [
      {
        "color": "white",
        "name": "Starlight Seal"
      },
      {
        "color": "violet",
        "name": "Nebular Seal"
      },
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      }
    ],
    "epigraph": "A crown is only a circle that has learned to hold its light. Thorns are the turns you did not expect.",
    "notes": [
      "An instrument with no light upon it cannot be part of the answer.",
      "Let a well carry the ray; do not ask it to turn."
    ],
    "completion": "The crown closes around a circle of thorns. Corona Borealis shines, unbowed.",
    "par": 14,
    "solution": 16383,
    "rotatables": 14
  },
  {
    "id": "gilded-labyrinth",
    "numeral": "XI",
    "title": "The Gilded Labyrinth",
    "constellation": "Andromeda",
    "difficulty": "Master",
    "width": 15,
    "height": 10,
    "board": [
      "...............",
      ".R...r.#.......",
      "....../........",
      "..2a.R........#",
      ".r.r......4....",
      ".....3#R..ap.r.",
      "...............",
      "..../.....r..R.",
      "1v.p.p.p..rr.c5",
      "........./....."
    ],
    "sources": [
      {
        "x": 10,
        "y": 10,
        "dir": 0
      }
    ],
    "targets": [
      {
        "color": "violet",
        "name": "Nebular Seal"
      },
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "white",
        "name": "Starlight Seal"
      },
      {
        "color": "amber",
        "name": "Gold Echo"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      }
    ],
    "epigraph": "The labyrinth was never built of stone. It is built of straight lines that seem, at first, to agree.",
    "notes": [
      "Five seals, five colours and echoes. Count the rays before you turn a single glass.",
      "A ray that leaves the plate is spent — unless another branch still finds its way."
    ],
    "completion": "Andromeda steps free of the labyrinth. Every straight line has kept its promise.",
    "par": 15,
    "solution": 32767,
    "rotatables": 15
  },
  {
    "id": "ophiuchus",
    "numeral": "XII",
    "title": "Ophiuchus, the Last Light",
    "constellation": "Ophiuchus",
    "difficulty": "Grandmaster",
    "width": 15,
    "height": 10,
    "board": [
      ".\\....2........",
      "......c.R.r..Q.",
      "........a\\.....",
      "........5......",
      "..#.q3r.P.p..P.",
      ".....v...1ar...",
      ".......\\p.r.R.4",
      "...........r.R.",
      "....#r..R.r.R..",
      ".....#........."
    ],
    "sources": [
      {
        "x": 4,
        "y": -1,
        "dir": 2
      }
    ],
    "targets": [
      {
        "color": "amber",
        "name": "Solar Seal"
      },
      {
        "color": "cyan",
        "name": "Lunar Seal"
      },
      {
        "color": "violet",
        "name": "Nebular Seal"
      },
      {
        "color": "white",
        "name": "Starlight Seal"
      },
      {
        "color": "amber",
        "name": "Gold Echo"
      }
    ],
    "epigraph": "The serpent-bearer holds the last darkness. Turn every glass, and the sky will remember its shape.",
    "notes": [
      "Every turn is a promise. The final plate keeps all of them at once.",
      "There is exactly one arrangement of the glass that restores the sky."
    ],
    "completion": "The last seal opens. Above the dome, the heavens rearrange themselves into a single, unbroken figure — and the observatory is dark no longer.",
    "par": 16,
    "solution": 65535,
    "rotatables": 16
  }
];
