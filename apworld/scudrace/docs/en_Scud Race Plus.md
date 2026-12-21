# Scud Race Plus

## What does randomization do to this game?

Courses, Reverse mode, the four GT cars, the four hidden Super Beginner
vehicles and, optionally, the two transmissions (Automatic and Manual) start
locked. You begin with one random course, one random GT car and, when
transmissions are randomized, one transmission (Automatic by default).
Locked courses, cars and transmissions cannot be selected in the game menu:
the desktop client steers past locked choices and blocks confirmation. A race
on locked content never sends checks.

Reverse is a session option in the Single Player menu. The client only allows
it once you own the corresponding Reverse item. Super Beginner always runs
forward.

## What counts as a location check?

Each enabled course and direction has its own **Finish the Race**, **Top 20**,
**Top 15**, **Top 10**, **Top 5**, **Top 4**, **Top 3**, **Top 2** and
**1st Place** checks. Only the final position counts. Finishing eighth earns
Finish, Top 20, Top 15 and Top 10 even if you reached fifth earlier. A win
earns every remaining placement for that variant. Time Up earns no finish or
placement checks.

**Overtakes and completed laps** accumulate across eligible races, including
races that end in Time Up. The client sends milestones during play and stores
partial totals locally per seed, team and slot. Overtakes are estimated from
gains in rank unless the game exposes a native cumulative counter. Passing
the same car again counts again; changes between samples can be missed.

Finish-race milestones count completed races, including repeats. The default
thresholds are 1, 3, 5, 7 and 10, then every five through 100. Time Up never
counts as a finish. Generate a new seed after changing progression options;
existing seeds keep the location list they were generated with.

## What are Scud Coins?

Scud Coins are filler items. In **F9 → Items**, spend the configured number
of coins to create a global Archipelago hint. The desktop client chooses an
eligible missing progression location, taking the selected goal into account,
and sends the official \`CreateHints\` protocol command with **Priority** status.

This is a real server-side hint, not a private client message. Archipelago
stores it for the multiworld tracker and distributes the standard hint to the
relevant players. The client also mirrors the server-rendered hint wording into
room chat so the whole room sees the announcement. Purchases are stored per
installation and synchronized through DataStorage so two computers do not
overwrite each other's records. If no eligible target remains, coins are not
spent.

## What is the goal?

| Goal | How to complete it |
|---|---|
| \`win_all_courses\` (default) | Win every enabled forward course. Reverse wins do not replace forward wins. |
| \`win_count\` | Win \`wins_required\` different course variants. Reverse counts as a separate variant. |
| \`trophy_hunt\` | Collect the configured percentage of Trophy Pieces shuffled across the multiworld. |
| \`grand_slam\` | Win every enabled variant, including all enabled Reverse races. |
| \`podium\` | Finish within the configured Top N on \`podium_required\` distinct variants. |
| \`final_boss\` | Win \`final_boss_wins_required\` other variants, then win Expert Reverse with Manual. Use forward Expert if Reverse is off. |
| \`check_percentage\` | Complete \`check_percentage_required\` percent of your own enabled checks. |

For the \`podium\` goal, \`podium_required\` is the number of distinct course
variants that must meet the finishing-position threshold. \`podium_position\`
sets that threshold from **Top 1** through **Top 5**. For example,
\`podium_position: 5\` counts a finish in fifth place or better. Each variant
counts once, even when you achieve the threshold repeatedly. The matching
position location must be checked for the goal to advance. These settings are
saved in the player YAML and require a newly generated seed.

## Optional GT paint unlocks

Set \`paint_unlocks: true\` in the player YAML to add up to eight cosmetic
**Paint Scheme** items to the pool. The option is off by default and does not
change existing seeds. Each item unlocks a named GT palette color in the
desktop client's GT paint studio. The custom paint affects the dominant
primary body-color material while preserving secondary body colors, trim,
glass and decals. Paint items do not affect racing progression or car access.

## Desktop client features

The desktop client reports races automatically and provides the F9 panel for
Connection, Items, Stats, Chat and YAML. The Stats tab includes shared race
history, aggregate session totals, exports in CSV or JSON, grouped check
progress, local notification preferences and multiworld comparisons for
Scud Race slots on the same team.

The optional in-race HUD can show the selected car and course, transmission,
position, lap, overtakes, goal progress and the closest unfinished milestones.
Its widgets can be reordered, added or removed. The HUD supports separate
primary and accent colors, and its layout and preferences are stored locally.
The F9 panel itself can be resized, with its dimensions remembered on the
computer. Local settings can be exported and restored with Settings backup.

## What does another world's item look like?

The desktop client displays a notification when you send or receive an item,
for example: **Unlocked: Car: McLaren F1 GTR — from Player2**. Chat also uses
distinct styling for players, item classifications, locations and official
hints.
