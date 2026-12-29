/**
 * Import creator-verified real-world gameplay playlists from YouTube into
 * prototype/public/data/community-tests.json, matched strictly to standalone Steam AppIDs.
 *
 * Usage:
 *   node --experimental-sqlite scripts/import-creator-playlist.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DB_PATH = path.join(ROOT, "web", "releases", "catalogue.sqlite");
const OUT_PATH = path.join(ROOT, "prototype", "public", "data", "community-tests.json");

const CREATORS = [
  {
    id: "lowest-end-gaming",
    name: "Lowest-end gaming",
    channelUrl: "https://www.youtube.com/@Lowestendgaming",
    permission: "Written email permission granted 2026-12-19",
    rig: {
      cpu: "intel core i5-8265u",
      cpuLabel: "Intel Core i5-8265U",
      gpu: "intel uhd graphics 620",
      gpuLabel: "Intel UHD 620",
      ramGb: 16,
      ramNote: "16 GB dual-channel DDR4",
    },
    playlists: [
      { id: "PL7GXx7pWNPJdhcFuFrlRDEUligCmzQcvK", outcome: "playable" },
      { id: "PL7GXx7pWNPJeJPV8rt-q_InnXMpZ3Brvb", outcome: "failed" },
    ],
  },
  {
    id: "gpu-benchmark-library",
    name: "GPU Benchmark Library",
    channelUrl: "https://www.youtube.com/@gamingbenchmarks7309",
    permission: "Written email permission granted 2026-12-26 (multi-GPU compilations invited 2026-12-26)",
    rig: {
      cpu: "intel core i7-3770",
      cpuLabel: "Intel Core i7-3770",
      gpu: "intel hd graphics 4000",
      gpuLabel: "Intel HD 4000",
      ramGb: 8,
      ramNote: "8 GB DDR3 1600 MHz (2x4 GB dual-channel)",
    },
    chapterVideos: [
      {
        videoId: "pEccZeKFKwg",
        outcome: "playable",
        rig: {
          cpu: "intel core i7-3770",
          cpuLabel: "Intel Core i7-3770",
          gpu: "intel hd graphics 4000",
          gpuLabel: "Intel HD 4000",
          ramGb: 8,
          ramNote: "8 GB DDR3 1600 MHz (2x4 GB dual-channel)",
        },
      },
      {
        videoId: "mzCeS10gWyc",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-3470",
          cpuLabel: "Intel Core i5-3470",
          gpu: "intel hd graphics 2500",
          gpuLabel: "Intel HD 2500",
          ramGb: 8,
          ramNote: "8 GB DDR3 1600 MHz dual-channel",
        },
      },
      {
        videoId: "tWJAkQCb_ns",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gt 1030 gddr5",
          gpuLabel: "NVIDIA GT 1030 (2 GB)",
          ramGb: 32,
          ramNote: "32 GB DDR4 2666 MHz dual-channel · 720p",
        },
      },
      {
        videoId: "kw6QyUUiEfw",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gtx 750 ti",
          gpuLabel: "NVIDIA GTX 750 Ti",
          ramGb: 32,
          ramNote: "32 GB DDR4 2666 MHz dual-channel · 1080p/720p",
        },
      },
      {
        videoId: "Xsm5ZXNz8gk",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gtx 750 ti",
          gpuLabel: "NVIDIA GTX 750 Ti",
          ramGb: 32,
          ramNote: "32 GB DDR4 2666 MHz dual-channel · 1080p/720p",
        },
      },
      {
        videoId: "2hZJMICR-3g",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gtx 750 ti",
          gpuLabel: "NVIDIA GTX 750 Ti",
          ramGb: 32,
          ramNote: "32 GB DDR4 2666 MHz dual-channel · 1080p 60 FPS",
        },
      },
      {
        videoId: "46H7f86Y2GM",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gtx 750 ti",
          gpuLabel: "NVIDIA GTX 750 Ti",
          ramGb: 32,
          ramNote: "1080p test bench",
        },
      },
      {
        videoId: "nbgXrFEkvys",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gtx 750",
          gpuLabel: "NVIDIA GTX 750 (1 GB)",
          ramGb: 32,
          ramNote: "1080p test bench",
        },
      },
      {
        videoId: "OAGbyNMuInM",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "intel uhd graphics 630",
          gpuLabel: "Intel UHD 630",
          ramGb: 32,
          ramNote: "32 GB DDR4 2666 MHz dual-channel · 720p",
        },
      },
      {
        videoId: "b1HBTscURAc",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "intel uhd graphics 630",
          gpuLabel: "Intel UHD 630",
          ramGb: 32,
          ramNote: "Desktop i5-10400 test bench",
        },
      },
      {
        videoId: "Ud6UqJqNjII",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "intel uhd graphics 630",
          gpuLabel: "Intel UHD 630",
          ramGb: 32,
          ramNote: "1080p test bench",
        },
      },
      {
        videoId: "p-kpMSOctpU",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "intel uhd graphics 630",
          gpuLabel: "Intel UHD 630",
          ramGb: 32,
          ramNote: "720p/1080p test bench",
        },
      },
      {
        videoId: "wMYDmJnsG_Y",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "intel uhd graphics 630",
          gpuLabel: "Intel UHD 630",
          ramGb: 32,
          ramNote: "Desktop i5-10400 test bench",
        },
      },
      {
        videoId: "eF8Q_rB2f7w",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "intel uhd graphics 630",
          gpuLabel: "Intel UHD 630",
          ramGb: 32,
          ramNote: "1080p test bench",
        },
      },
      {
        videoId: "XAZd0NLy0JI",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gtx 1050 2gb",
          gpuLabel: "NVIDIA GTX 1050 (2 GB)",
          ramGb: 32,
          ramNote: "1080p test bench",
        },
      },
      {
        videoId: "Zk-VFDdybFY",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "nvidia gtx 1050 ti",
          gpuLabel: "NVIDIA GTX 1050 Ti",
          ramGb: 32,
          ramNote: "32 GB DDR4 2666 MHz dual-channel · 1080p",
        },
      },
      {
        videoId: "EskLDzS30mI",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "amd radeon rx 570",
          gpuLabel: "AMD RX 570 (4 GB)",
          ramGb: 32,
          ramNote: "1080p test bench",
        },
      },
      {
        videoId: "5l9682z8mBU",
        outcome: "playable",
        rig: {
          cpu: "intel core i5-10400",
          cpuLabel: "Intel Core i5-10400",
          gpu: "amd radeon rx 570",
          gpuLabel: "AMD RX 570 (4 GB)",
          ramGb: 32,
          ramNote: "1440p test bench",
        },
      },
    ],
  },
  {
    id: "beisepimp",
    name: "Beisepimp",
    channelUrl: "https://www.youtube.com/@Beisepimp",
    permission: "Written email permission granted 2026-12-26",
    rig: {
      cpu: "intel n100",
      cpuLabel: "Intel N100",
      gpu: "intel uhd graphics 24eu",
      gpuLabel: "Intel UHD 24EU (N100)",
      ramGb: 12,
      ramNote: "12 GB DDR5 4800 MHz (Chuwi MiniBook X)",
    },
    chapterVideos: [
      {
        videoId: "G3Zr4O_LWDQ",
        outcome: "playable",
        explicitChapters: [
          { timestamp: "1:45", seconds: 105, title: "Grand Theft Auto V Enhanced" },
          { timestamp: "3:18", seconds: 198, title: "Left 4 Dead 2" },
          { timestamp: "4:16", seconds: 256, title: "Fall Guys" },
          { timestamp: "4:57", seconds: 297, title: "Counter-Strike 2" },
          { timestamp: "5:25", seconds: 325, title: "Cyberpunk 2077" },
          { timestamp: "5:48", seconds: 348, title: "Dead by Daylight" },
          { timestamp: "7:33", seconds: 453, title: "Overwatch 2" },
          { timestamp: "8:41", seconds: 521, title: "Half-Life 2" },
          { timestamp: "9:02", seconds: 542, title: "Risen 3 - Titan Lords" },
          { timestamp: "9:02", seconds: 542, title: "Dota 2" },
          { timestamp: "9:02", seconds: 542, title: "Euro Truck Simulator 2" },
        ],
      },
    ],
  },
  {
    id: "g00df3lla-hq",
    name: "G00DF3LLA HQ",
    channelUrl: "https://www.youtube.com/@G00DF3LLA-HQ",
    permission: "Written email permission + 149-game list approved 2026-12-27",
    rig: {
      cpu: "intel core i5-1135g7",
      cpuLabel: "Intel Core i5-1135G7",
      gpu: "intel iris xe 80 eu",
      gpuLabel: "Intel Iris Xe (80 EU)",
      ramGb: 8,
      ramNote: "8 GB DDR4 3200 MHz (2x4 GB dual-channel)",
    },
    playlists: [
      { id: "PLZZWyajGbrsE", outcome: "playable" },
    ],
  },
  {
    id: "azz-channel",
    name: "Azz Channel",
    channelUrl: "https://www.youtube.com/@Azz_Channel",
    permission: "Written email permission + 27-game list approved 2026-12-27",
    rig: {
      cpu: "amd ryzen 3 3200g",
      cpuLabel: "AMD Ryzen 3 3200G",
      gpu: "amd radeon vega 8",
      gpuLabel: "AMD Radeon Vega 8",
      ramGb: 16,
      ramNote: "16 GB dual-channel RAM",
    },
    chapterVideos: [
      {
        videoId: "NUp_uFy7BSE",
        outcome: "playable",
        explicitChapters: [
          { timestamp: "0:39", seconds: 39, title: "American Truck Simulator" },
          { timestamp: "1:19", seconds: 79, title: "Avatar Legends: The Fighting Game" },
          { timestamp: "1:50", seconds: 110, title: "Beast of Reincarnation" },
          { timestamp: "2:20", seconds: 140, title: "Blood Strike" },
          { timestamp: "3:03", seconds: 183, title: "Counter-Strike 2" },
          { timestamp: "3:43", seconds: 223, title: "Cyberpunk 2077" },
          { timestamp: "4:32", seconds: 272, title: "DragonSword : Awakening" },
          { timestamp: "5:20", seconds: 320, title: "DEATH STRANDING 2: ON THE BEACH" },
          { timestamp: "6:02", seconds: 362, title: "Echoes of Aincrad" },
          { timestamp: "6:42", seconds: 402, title: "eFootball" },
          { timestamp: "7:25", seconds: 445, title: "The Lord of the Rings: War in the North - Legacy Edition" },
          { timestamp: "8:05", seconds: 485, title: "God of War Ragnarok" },
          { timestamp: "9:01", seconds: 541, title: "Gothic 1 Remake" },
          { timestamp: "9:37", seconds: 577, title: "Halo: Campaign Evolved" },
          { timestamp: "10:17", seconds: 617, title: "Invincible VS" },
          { timestamp: "10:48", seconds: 648, title: "LEGO Batman: Legacy of the Dark Knight" },
          { timestamp: "11:39", seconds: 699, title: "MARVEL Tokon: Fighting Souls" },
          { timestamp: "12:19", seconds: 739, title: "MotoGP 26" },
          { timestamp: "12:59", seconds: 779, title: "Mortal Shell II" },
          { timestamp: "14:06", seconds: 846, title: "Palworld" },
          { timestamp: "14:46", seconds: 886, title: "PRAGMATA" },
          { timestamp: "15:27", seconds: 927, title: "PUBG: BATTLEGROUNDS" },
          { timestamp: "16:07", seconds: 967, title: "Red Dead Redemption 2" },
          { timestamp: "16:50", seconds: 1010, title: "Resident Evil Requiem" },
          { timestamp: "17:30", seconds: 1050, title: "RIDE 6" },
          { timestamp: "18:05", seconds: 1085, title: "The Sinking City 2" },
          { timestamp: "18:36", seconds: 1116, title: "UNCHARTED: Legacy of Thieves Collection" },
        ],
      },
    ],
  },
  {
    id: "just-gaming",
    name: "Just Gaming",
    channelUrl: "https://www.youtube.com/@JustGaming995",
    permission: "Written email permission + 202-game list approved 2026-12-29",
    rig: {
      cpu: "intel core i5-1235u",
      cpuLabel: "Intel Core i5-1235U",
      gpu: "intel iris xe 80 eu",
      gpuLabel: "Intel Iris Xe (80 EU)",
      ramGb: 16,
      ramNote: "16 GB dual-channel RAM (2x8 GB, Acer Aspire)",
    },
    rigOverrides: [
      {
        match: /i7[\s-]*1360p/i,
        rig: {
          cpu: "intel core i7-1360p",
          cpuLabel: "Intel Core i7-1360P",
          gpu: "intel iris xe 96 eu",
          gpuLabel: "Intel Iris Xe (96 EU)",
          ramGb: 16,
          ramNote: "16 GB RAM",
        },
      },
    ],
    playlists: [
      { id: "PLAwT7Trlwlvv_mcvSm0IomRnybzUmb6GA", outcome: "playable" },
    ],
  },
];

// Explicit safe aliases for common YouTube title shorthand -> exact Steam title
const TITLE_ALIASES = new Map([
  ["rdr1", "red dead redemption"],
  ["rdr 1", "red dead redemption"],
  ["rdr2", "red dead redemption 2"],
  ["rdr 2", "red dead redemption 2"],
  ["gta 5", "grand theft auto v legacy"],
  ["gta v", "grand theft auto v legacy"],
  ["gta 4", "grand theft auto iv the complete edition"],
  ["gta iv", "grand theft auto iv the complete edition"],
  ["nfs hot pursuit remastered", "need for speed hot pursuit remastered"],
  ["nfs rivals", "need for speed rivals"],
  ["nfs most wanted", "need for speed most wanted"],
  ["nfs payback", "need for speed payback"],
  ["nfs heat", "need for speed heat"],
  ["nfs unbound", "need for speed unbound"],
  ["mgsv", "metal gear solid v the phantom pain"],
  ["mgs v", "metal gear solid v the phantom pain"],
  ["ac black flag", "assassin s creed iv black flag"],
  ["ac unity", "assassin s creed unity"],
  ["ac syndicate", "assassin s creed syndicate"],
  ["ac origins", "assassin s creed origins"],
  ["ac odyssey", "assassin s creed odyssey"],
  ["ac valhalla", "assassin s creed valhalla"],
  ["ac mirage", "assassin s creed mirage"],
  ["cod mw3", "call of duty modern warfare 3 2011"],
  ["re2 remake", "resident evil 2"],
  ["re3 remake", "resident evil 3"],
  ["re4 remake", "resident evil 4"],
  ["resident evil 4 remake", "resident evil 4"],
  ["resident evil 2 remake", "resident evil 2"],
  ["resident evil 3 remake", "resident evil 3"],
  ["batman arkham asylum", "batman arkham asylum game of the year edition"],
  ["batman arkham city", "batman arkham city game of the year edition"],
  ["batman arkham origins", "batman arkham origins"],
  ["batman arkham knight", "batman arkham knight"],
  ["skyrim", "the elder scrolls v skyrim special edition"],
  ["witcher 3", "the witcher 3 wild hunt"],
  ["the witcher 3", "the witcher 3 wild hunt"],
  ["crysis 1", "crysis"],
  ["crysis 2", "crysis 2 maximum edition"],
  ["crysis 3", "crysis 3"],
  ["crysis warhead", "crysis warhead"],
  ["tomb raider 2013", "tomb raider game of the year"],
  ["dead space 2008", "dead space 2008"],
  ["sleeping dogs", "sleeping dogs definitive edition"],
  ["mafia 2", "mafia ii classic"],
  ["mafia ii", "mafia ii classic"],
  ["far cry 3", "far cry 3"],
  ["far cry 4", "far cry 4"],
  ["far cry 5", "far cry 5"],
  ["middle earth shadow of mordor", "middle earth shadow of mordor"],
  ["middle earth shadow of war", "middle earth shadow of war"],
  ["red faction guerrilla", "red faction guerrilla re mars tered"],
  ["enslaved odyssey to the west", "enslaved odyssey to the west premium edition"],
  ["medal of honor 2010", "medal of honor"],
  ["forza horizon 4", "forza horizon 4"],
  ["nier replicant", "nier replicant ver 1 22474487139"],
  ["star wars jedi fallen order", "star wars jedi fallen order"],
  ["assassin s creed 3", "assassin s creed iii"],
  ["call of duty modern warfare", "call of duty 4 modern warfare 2007"],
  ["call of duty modern warfare 2", "call of duty modern warfare 2 2009"],
  ["dead space", "dead space 2008"],
  ["deus ex human revolution", "deus ex human revolution director s cut"],
  ["fear", "f e a r"],
  ["fear 2", "f e a r 2 project origin"],
  ["fear 3", "f e a r 3"],
  ["kane lynch 2", "kane lynch 2 dog days"],
  ["kane lynch dead men", "kane lynch dead men"],
  ["mass effect", "mass effect 2007"],
  ["mass effect 2", "mass effect 2 2010 edition"],
  ["mass effect 3", "mass effect 3 n7 digital deluxe edition 2012"],
  ["need for speed most wanted 2012", "need for speed most wanted"],
  ["saints row iv", "saints row iv re elected"],
  ["serious sam 3", "serious sam 3 bfe"],
  ["splinter cell blacklist", "tom clancy s splinter cell blacklist"],
  ["splinter cell conviction", "tom clancy s splinter cell conviction"],
  ["the elder scrolls iv oblivion", "the elder scrolls iv oblivion game of the year edition 2009"],
  ["the elder scrolls v skyrim", "the elder scrolls v skyrim"],
  ["prince of persia 2008", "prince of persia"],
  ["s t a l k e r call of pripyat", "s t a l k e r call of pripyat"],
  ["s t a l k e r clear sky", "s t a l k e r clear sky"],
  ["s t a l k e r shadow of chernobyl", "s t a l k e r shadow of chernobyl"],
  ["saboteur", "the saboteur"],
  ["oblivion", "the elder scrolls iv oblivion game of the year edition 2009"],
  ["chaos theory", "tom clancy s splinter cell chaos theory"],
  ["conviction", "tom clancy s splinter cell conviction"],
  ["grand theft auto 5", "grand theft auto v legacy"],
  ["grand theft auto 4", "grand theft auto iv the complete edition"],
  ["skyrim special edition", "the elder scrolls v skyrim special edition"],
  ["dying light 2", "dying light 2 stay human reloaded edition"],
  ["dying light 2 stay human", "dying light 2 stay human reloaded edition"],
  ["kingdom come deliverance 2", "kingdom come deliverance ii"],
  ["silent hill 2 remake", "silent hill 2"],
  ["dead space 2023", "dead space"],
  ["resident evil 7", "resident evil 7 biohazard"],
  ["call of duty black ops 3", "call of duty black ops iii"],
  ["call of duty ww2", "call of duty wwii"],
  ["call of duty 4 modern warfare", "call of duty 4 modern warfare 2007"],
  ["call of duty modern warfare 3", "call of duty modern warfare 3 2011"],
  ["battlefield 5", "battlefield v"],
  ["dark souls 2", "dark souls ii scholar of the first sin"],
  ["dark souls 3", "dark souls iii"],
  ["doom 2016", "doom"],
  ["hitman 3", "hitman world of assassination"],
  ["mafia 3", "mafia iii definitive edition"],
  ["just cause 4", "just cause 4 reloaded"],
  ["ghost recon wildlands", "tom clancy s ghost recon wildlands"],
  ["star wars battlefront 2", "star wars battlefront ii"],
  ["state of decay 2", "state of decay 2 juggernaut edition"],
  ["mount blade 2 bannerlord", "mount blade ii bannerlord"],
  ["marvel s spider man", "marvel s spider man remastered"],
  ["marvels spider man", "marvel s spider man remastered"],
  ["spider man miles morales", "marvel s spider man miles morales"],
  ["final fantasy vii remake", "final fantasy vii remake intergrade"],
  ["final fantasy 7 remake", "final fantasy vii remake intergrade"],
  ["nioh 2", "nioh 2 the complete edition"],
  ["remnant 2", "remnant ii"],
  ["uncharted 4", "uncharted legacy of thieves collection"],
  ["thief 2014", "thief"],
  ["system shock remake", "system shock"],
  ["plague tale innocence", "a plague tale innocence"],
  ["bully", "bully scholarship edition"],
  ["dragon s dogma", "dragon s dogma dark arisen"],
  ["dead rising 3", "dead rising 3 apocalypse edition"],
  ["bulletstorm", "bulletstorm full clip edition"],
  ["max payne 2", "max payne 2 the fall of max payne"],
  ["hellblade senuas sacrifice enhanced", "hellblade senua s sacrifice"],
  ["saints row 4", "saints row iv re elected"],
  ["saints row 2022", "saints row"],
  ["alone in the dark 2024", "alone in the dark"],
  ["the witcher 3 next gen", "the witcher 3 wild hunt"],
  ["ac 2", "assassin s creed 2"],
  ["ac brotherhood", "assassin s creed brotherhood"],
  ["ac 3", "assassin s creed iii"],
  ["ac rogue", "assassin s creed rogue"],
  ["assassins creed 3", "assassin s creed iii"],
  ["assassins creed 4 black flag", "assassin s creed iv black flag"],
  ["assassins creed iv black flag", "assassin s creed iv black flag"],
  ["assassins creed mirage", "assassin s creed mirage"],
  ["assassins creed syndicate", "assassin s creed syndicate"],
  ["assassins creed valhalla", "assassin s creed valhalla"],
  ["arkham asylum", "batman arkham asylum game of the year edition"],
  ["arkham city", "batman arkham city game of the year edition"],
  ["arkham origins", "batman arkham origins"],
  ["gun 2005", "gun"],
  ["borderlands 2009", "borderlands game of the year"],
  ["nioh the complete edition", "nioh complete edition"],
  ["gta v enhanced edition pc with online mode", "grand theft auto v enhanced"],
  ["world war z aftermath", "world war z"],
  ["batman the enemy within", "batman the enemy within the telltale series"],
  ["disco elysium", "disco elysium the final cut"],
  ["sea of thieves", "sea of thieves 2025 edition"],
  ["civilization 6", "sid meier s civilization vi"],
  ["shadow tactics blades of shogun", "shadow tactics blades of the shogun"],
  ["spider man remastered", "marvel s spider man remastered"],
  ["marvel s spider man miles morales", "marvel s spider man miles morales"],
  ["shadow of tomb raider", "shadow of the tomb raider definitive edition"],
  ["shadow of the tomb raider", "shadow of the tomb raider definitive edition"],
  ["pubg pc", "pubg battlegrounds"],
  ["grand theft auto v", "grand theft auto v legacy"],
  ["gta san andreas definitive edition", "grand theft auto san andreas the definitive edition"],
  ["gta vice city definitive edition", "grand theft auto vice city the definitive edition"],
  ["f i s t", "f i s t forged in shadow torch"],
  ["ghostbusters remastered", "ghostbusters the video game remastered"],
  ["the outer worlds spacers choice edition", "the outer worlds spacer s choice edition"],
  ["uncharted 4 a thief s end", "uncharted legacy of thieves collection"],
  ["uncharted the lost legacy", "uncharted legacy of thieves collection"],
  ["the last of us part ii", "the last of us part ii remastered"],
  ["fc 26", "ea sports fc 26"],
  ["overwatch", "overwatch 2"],
  ["cyberpunk 2077 phantom liberty", "cyberpunk 2077"],
  ["outer wilds echoes of the eye", "outer wilds"],
  ["until dawn remake", "until dawn"],
  ["shin chan shiro of coal town", "shin chan shiro and the coal town"],
  ["invincibles vs", "invincible vs"],
  ["nier automata game of the yorha edition", "nier automata"],
  ["ghost of tsushima", "ghost of tsushima director s cut"],
]);

// Classics whose original editions are delisted on Steam (avoid matching unrelated indie or heavier Remastered editions)
const CHAPTER_SKIP_TITLES = new Set(["area 51", "crysis", "burnout paradise"]);

const SKIP_VIDEO_PATTERN =
  /\b(pc\s*port|emulator|rpcs3|yuzu|ryujinx|cemu|xenia|xemu|shadps4|pcsx2|ppsspp|switch\s*2|60\+\s*games|12\s+best\s+games|4\s+new\s+games|5\s+new\s+games|3\s+new\s+games|part\s*\d+|zelda|bloodborne|driveclub|killzone|infamous\s+second\s+son|shadow\s+of\s+the\s+colossus|the\s+order\s*1886|dante'?s\s+inferno|god\s+of\s+war\s+iii|uncharted.*nathan\s+drake|gears\s+of\s+war.*judgment|forza\s+horizon\s+2|driver.*san\s+francisco|fortnite|genshin\s+impact|valorant|roblox|minecraft|bgmi|xdefiant|error\s+fix|detailed\s+tutorial|hytale)\b/i;

function norm(str) {
  return String(str || "")
    .replace(/[™®©]/g, " ")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[:'’".,!?()[\]–—\-_/\\|+&]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanVideoTitle(title) {
  let s = String(title || "").trim();
  const flip = s.match(/^intel\s+iris\s+xe(\s+graphics)?\s*\|\s*(.+)$/i);
  if (flip) s = flip[2];

  s = s
    .replace(/^(playing|trying to play|testing|can intel (uhd 620|iris xe) run|benchmarking)\s+/i, "")
    .replace(/\s*\|.*$/i, "")
    .replace(/\s+(performance\s+(test|benchmark)|fps\s+test|benchmark)\s*[:\-–—].*$/i, "")
    .replace(/\s+(performance\s+(test|benchmark)|fps\s+test|benchmark)\s+(on|using|with)\s+.*$/i, "")
    .replace(/\s+(performance\s+(test|benchmark)|fps\s+test|benchmark|gameplay|retest|playtest)\s*$/i, "")
    .replace(/\s+(finally\s+)?(fixed|red\s+glare\s+fixed)(\s+on\s+.*)?!?$/i, "")
    .replace(/\s+tested\s+(on\s+)?(intel\s+)?(uhd|iris|i5|i7).*$/i, "")
    .replace(/\s+(on|using|with)\s+(my\s+)?(intel\s+)?(uhd\s*(graphics\s*)?620|iris\s+xe|i5[\s-]*1135g7|i5[\s-]*1235u|i7[\s-]*1360p|core\s*i5).*$/i, "")
    .replace(/\s+test\s*[-–—]\s*(i5|i7|intel).*$/i, "")
    .replace(/\s*[-–—]\s*(1080p|720p|intel\s+(uhd|iris|core)|i5[\s-]*1235u).*$/i, "")
    .replace(/\s+(tested|on)\s*$/i, "")
    .replace(/\s*\((intel\s+(uhd|iris)|pc|2023\s*remake|road\s*rash\s*sequel|remastered)[^)]*\)/gi, "")
    .replace(/\s*#\w+/g, "")
    .replace(/[\u{1F300}-\u{1FAFF}]/gu, "")
    .trim();
  return s;
}

function extractVideosAndContinuation(rootObj) {
  const videos = [];
  let continuationToken = null;

  function walk(node) {
    if (!node || typeof node !== "object") return;
    if (node.lockupViewModel) {
      const l = node.lockupViewModel;
      const vid =
        l.contentId ||
        l.rendererContext?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId;
      const title = l.metadata?.lockupMetadataViewModel?.title?.content || "";
      if (vid && title) {
        videos.push({ videoId: vid, title, url: `https://youtu.be/${vid}` });
      }
    }
    if (node.playlistVideoRenderer) {
      const r = node.playlistVideoRenderer;
      const title =
        r.title?.runs?.map((x) => x.text).join("") || r.title?.simpleText || "";
      if (r.videoId && title) {
        videos.push({ videoId: r.videoId, title, url: `https://youtu.be/${r.videoId}` });
      }
    }
    if (!continuationToken && node.continuationCommand?.token && /^4qmFsg/.test(node.continuationCommand.token)) {
      continuationToken = node.continuationCommand.token;
    }
    if (!continuationToken && node.continuationEndpoint?.continuationCommand?.token) {
      continuationToken = node.continuationEndpoint.continuationCommand.token;
    }
    for (const v of Object.values(node)) walk(v);
  }

  walk(rootObj);
  return { videos, continuationToken };
}

async function fetchFullPlaylist(playlistId) {
  const headers = {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
    Cookie: "CONSENT=YES+cb.20230531-04-p0.en+FX+908; SOCS=CAI",
  };

  const pageRes = await fetch(`https://www.youtube.com/playlist?list=${playlistId}`, { headers });
  const html = await pageRes.text();
  const dataMatch = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
  const apiKeyMatch = html.match(/"INNERTUBE_API_KEY":"([^"]+)"/);
  const clientVerMatch = html.match(/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/);
  if (!dataMatch) throw new Error(`No ytInitialData for ${playlistId}`);

  const seen = new Set();
  const all = [];
  const addBatch = (list) => {
    for (const v of list) {
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId);
        all.push(v);
      }
    }
  };

  let { videos, continuationToken } = extractVideosAndContinuation(JSON.parse(dataMatch[1]));
  addBatch(videos);

  const apiKey = apiKeyMatch?.[1];
  const clientVersion = clientVerMatch?.[1] || "2.20260101.00.00";
  let pages = 1;

  while (continuationToken && apiKey && pages < 12) {
    pages++;
    const contRes = await fetch(
      `https://www.youtube.com/youtubei/v1/browse?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          Origin: "https://www.youtube.com",
          Referer: `https://www.youtube.com/playlist?list=${playlistId}`,
        },
        body: JSON.stringify({
          context: {
            client: {
              clientName: "WEB",
              clientVersion,
              hl: "en",
              gl: "US",
            },
          },
          continuation: continuationToken,
        }),
      }
    );
    if (!contRes.ok) break;
    const contJson = await contRes.json();
    const next = extractVideosAndContinuation(contJson);
    if (next.videos.length === 0) break;
    addBatch(next.videos);
    continuationToken = next.continuationToken;
    await new Promise((r) => setTimeout(r, 350));
  }

  return { videos: all, pages };
}

function parseTimestampToSeconds(ts) {
  const parts = String(ts || "").split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

async function fetchChapterVideo(videoId) {
  const res = await fetch("https://www.youtube.com/youtubei/v1/player", {
    method: "POST",
    headers: { "Content-Type": "application/json", "User-Agent": "Mozilla/5.0" },
    body: JSON.stringify({
      videoId,
      context: { client: { clientName: "WEB", clientVersion: "2.20250101.00.00" } },
    }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} fetching chapters for ${videoId}`);
  const data = await res.json();
  const vd = data.videoDetails || {};
  const videoTitle = vd.title || videoId;
  const desc = vd.shortDescription || "";
  const chapters = [];
  for (const line of desc.split(/\r?\n/)) {
    const m = line.trim().match(/^(\d{1,2}:\d{2}(?::\d{2})?)\s+(.+)$/);
    if (!m) continue;
    const sec = parseTimestampToSeconds(m[1]);
    const gameTitle = m[2].trim();
    if (!gameTitle) continue;
    chapters.push({
      videoId,
      timestamp: m[1],
      seconds: sec,
      title: gameTitle,
      url: sec > 0 ? `https://youtu.be/${videoId}?t=${sec}` : `https://youtu.be/${videoId}`,
      fullTitle: `${gameTitle} (${m[1]} in ${videoTitle})`,
    });
  }
  return { chapters, videoTitle };
}

function loadSteamTitleIndex(db) {
  const rows = db
    .prepare(
      `
    SELECT t.appid, t.name, gc.positive
    FROM titles t
    JOIN discovery_titles d ON d.appid = t.appid
    JOIN game_cards gc ON gc.appid = t.appid
    LEFT JOIN catalogue_classifications cc ON cc.appid = t.appid
    WHERE coalesce(cc.exclude_from_recommendations, 0) = 0
  `
    )
    .all();

  const exact = new Map();
  const noEdition = new Map();
  const stripEd = (s) =>
    norm(s)
      .replace(
        /\b(definitive|remastered|enhanced|complete|goty|game of the year|special|anniversary|directors cut|director s cut|ultimate|deluxe|gold|premium|hd|legacy|classic)\s*(edition)?\b/g,
        " "
      )
      .replace(/\s+/g, " ")
      .trim();

  for (const r of rows) {
    const k = norm(r.name);
    const prev = exact.get(k);
    if (!prev || (r.positive ?? 0) > (prev.positive ?? 0)) exact.set(k, r);

    const k2 = stripEd(r.name);
    if (k2.length >= 4) {
      const prev2 = noEdition.get(k2);
      if (!prev2 || (r.positive ?? 0) > (prev2.positive ?? 0)) noEdition.set(k2, r);
    }
  }
  return { exact, noEdition, stripEd };
}

function matchSteamTitle(rawVideoTitle, index) {
  const cleaned = cleanVideoTitle(rawVideoTitle);
  if (!cleaned || cleaned.length < 2) return null;
  if (SKIP_VIDEO_PATTERN.test(cleaned) || SKIP_VIDEO_PATTERN.test(rawVideoTitle)) return null;

  const key = norm(cleaned);
  const aliased = TITLE_ALIASES.get(key) || key;

  if (index.exact.has(aliased)) return index.exact.get(aliased);
  if (index.exact.has(key)) return index.exact.get(key);

  // Try stripping trailing year like "Prey (2006)" -> "prey"
  const noYear = norm(cleaned.replace(/\(\s*(19|20)\d{2}\s*\)/g, ""));
  if (noYear !== key && index.exact.has(noYear)) return index.exact.get(noYear);

  // Only fall back to edition-stripped match when length >= 6 and well-known (> 1,000 positive reviews)
  const stripped = index.stripEd(aliased);
  if (stripped.length >= 6 && index.noEdition.has(stripped)) {
    const candidate = index.noEdition.get(stripped);
    const targetIsRemaster = /\bremaster(ed)?\b/i.test(candidate.name);
    const sourceIsRemaster = /\bremaster(ed)?\b/i.test(rawVideoTitle);
    if ((candidate.positive ?? 0) >= 1000 && (!targetIsRemaster || sourceIsRemaster)) return candidate;
  }

  return null;
}

async function run() {
  const db = new DatabaseSync(DB_PATH, { readOnly: true });
  const index = loadSteamTitleIndex(db);
  db.close();

  const contributors = [];
  const byAppid = {};

  for (const creator of CREATORS) {
    let playableMatched = 0;
    let failedMatched = 0;
    let totalVideos = 0;
    const seenAppForCreator = new Set();

    for (const pl of creator.playlists || []) {
      console.log(`Fetching playlist ${pl.id} (${pl.outcome}) for ${creator.name}...`);
      const { videos, pages } = await fetchFullPlaylist(pl.id);
      totalVideos += videos.length;
      console.log(`  fetched ${videos.length} videos across ${pages} page(s)`);

      for (const v of videos) {
        const cleanedForSkip = norm(cleanVideoTitle(v.title));
        if (CHAPTER_SKIP_TITLES.has(cleanedForSkip)) continue;
        const hit = matchSteamTitle(v.title, index);
        if (!hit) continue;
        const matchedOverride = (creator.rigOverrides || []).find((o) => o.match.test(v.title));
        const activeRig = matchedOverride ? matchedOverride.rig : creator.rig;
        const appKey = String(hit.appid);
        const dedupKey = `${creator.id}:${activeRig.gpu}:${appKey}`;
        // Playable playlist is processed first; don't overwrite a playable test with a failed duplicate
        if (seenAppForCreator.has(dedupKey)) continue;
        seenAppForCreator.add(dedupKey);

        if (!byAppid[appKey]) byAppid[appKey] = [];
        byAppid[appKey].push({
          creatorId: creator.id,
          creator: creator.name,
          channelUrl: creator.channelUrl,
          outcome: pl.outcome,
          gpu: activeRig.gpu,
          gpuLabel: activeRig.gpuLabel,
          cpu: activeRig.cpu,
          cpuLabel: activeRig.cpuLabel,
          ramGb: activeRig.ramGb,
          ramNote: activeRig.ramNote,
          videoUrl: v.url,
          videoTitle: v.title,
        });

        if (pl.outcome === "playable") playableMatched++;
        else failedMatched++;
      }
    }

    for (const cv of creator.chapterVideos || []) {
      const rig = cv.rig || creator.rig;
      let chapters;
      if (Array.isArray(cv.explicitChapters) && cv.explicitChapters.length) {
        console.log(`Loading ${cv.explicitChapters.length} explicit chapters for ${cv.videoId} (${rig.gpuLabel}, ${cv.outcome}) for ${creator.name}...`);
        chapters = cv.explicitChapters.map((ec) => ({
          videoId: cv.videoId,
          timestamp: ec.timestamp,
          seconds: ec.seconds,
          title: ec.title,
          url: ec.seconds > 0 ? `https://youtu.be/${cv.videoId}?t=${ec.seconds}` : `https://youtu.be/${cv.videoId}`,
          fullTitle: `${ec.title} (${ec.timestamp} in ${cv.videoId})`,
        }));
      } else {
        console.log(`Fetching chapter video ${cv.videoId} (${rig.gpuLabel}, ${cv.outcome}) for ${creator.name}...`);
        ({ chapters } = await fetchChapterVideo(cv.videoId));
      }
      totalVideos += chapters.length;
      const unmatched = [];
      let matched = 0;

      for (const ch of chapters) {
        if (CHAPTER_SKIP_TITLES.has(norm(ch.title))) {
          unmatched.push(ch.title);
          continue;
        }
        const hit = matchSteamTitle(ch.title, index);
        if (!hit) {
          unmatched.push(ch.title);
          continue;
        }
        const appKey = String(hit.appid);
        const dedupKey = `${creator.id}:${rig.gpu}:${appKey}`;
        if (seenAppForCreator.has(dedupKey)) continue;
        seenAppForCreator.add(dedupKey);

        if (!byAppid[appKey]) byAppid[appKey] = [];
        byAppid[appKey].push({
          creatorId: creator.id,
          creator: creator.name,
          channelUrl: creator.channelUrl,
          outcome: cv.outcome,
          gpu: rig.gpu,
          gpuLabel: rig.gpuLabel,
          cpu: rig.cpu,
          cpuLabel: rig.cpuLabel,
          ramGb: rig.ramGb,
          ramNote: rig.ramNote,
          videoUrl: ch.url,
          videoTitle: ch.fullTitle,
        });
        matched++;
        if (cv.outcome === "playable") playableMatched++;
        else failedMatched++;
      }
      console.log(`  matched ${matched}/${chapters.length} chapters; unmatched (${unmatched.length}): ${unmatched.slice(0, 15).join(", ")}${unmatched.length > 15 ? " ..." : ""}`);
    }

    const gpuList = Array.from(
      new Set([
        ...(creator.playlists?.length ? [creator.rig.gpu] : []),
        ...(creator.rigOverrides || []).map((o) => o.rig.gpu),
        ...(creator.chapterVideos || []).map((cv) => (cv.rig || creator.rig).gpu),
      ])
    );
    const gpuLabels = Array.from(
      new Set([
        ...(creator.playlists?.length ? [creator.rig.gpuLabel] : []),
        ...(creator.rigOverrides || []).map((o) => o.rig.gpuLabel),
        ...(creator.chapterVideos || []).map((cv) => (cv.rig || creator.rig).gpuLabel),
      ])
    );
    const uniqueApps = new Set(
      Object.entries(byAppid)
        .filter(([, runs]) => runs.some((r) => r.creatorId === creator.id))
        .map(([appid]) => appid)
    ).size;

    contributors.push({
      id: creator.id,
      name: creator.name,
      channelUrl: creator.channelUrl,
      rigLabel:
        gpuLabels.length > 1
          ? `${gpuLabels.length} GPUs (${gpuLabels.join(" · ")})`
          : `${creator.rig.cpuLabel} · ${creator.rig.gpuLabel} · ${creator.rig.ramNote}`,
      gpu: gpuList[0],
      gpus: gpuList,
      playableCount: playableMatched,
      failedCount: failedMatched,
      uniqueGamesCount: uniqueApps,
      totalVideosScanned: totalVideos,
    });
  }

  const output = {
    generatedAt: new Date().toISOString().slice(0, 10),
    contributors,
    totalGames: Object.keys(byAppid).length,
    games: byAppid,
  };

  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(output, null, 2), "utf8");
  console.log(`\nWrote ${OUT_PATH}`);
  console.log(JSON.stringify({ contributors, totalGames: output.totalGames }, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
