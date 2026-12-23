"""YAML options for Scud Race Plus."""
from __future__ import annotations

from dataclasses import dataclass

from Options import Choice, DeathLink, DefaultOnToggle, PerGameCommonOptions, Range, Toggle


class Goal(Choice):
    """
    Victory condition.

    - **win_all_courses**: win (1st place) on every enabled base course.
    - **win_count**: win (1st place) on a number of different course variants
      (see `wins_required`). Reverse variants count.
    - **trophy_hunt**: collect Trophy Pieces shuffled across the multiworld
      (see `trophy_pieces_total` and `trophy_pieces_percentage`).
    - **grand_slam**: win (1st place) on EVERY course variant, Reverse included.
    - **podium**: finish within the configured Top 1 through Top 5 on a number
      of different course variants (see `podium_required` and `podium_position`).
    - **final_boss**: win the final race (Expert Reverse — or Expert if Reverse is
      off — with the Manual transmission) after winning `final_boss_wins_required`
      other course variants.
    - **check_percentage**: complete a percentage of your own checks
      (see `check_percentage_required`).
    """
    display_name = "Goal"
    option_win_all_courses = 0
    option_win_count = 1
    option_trophy_hunt = 2
    option_grand_slam = 3
    option_podium = 4
    option_final_boss = 5
    option_check_percentage = 6
    default = 0


class WinsRequired(Range):
    """How many different course variants you must win (only for goal = win_count).
    Automatically lowered if it exceeds the number of variants in the seed."""
    display_name = "Wins Required"
    range_start = 1
    range_end = 9
    default = 4


class TrophyPiecesTotal(Range):
    """How many Trophy Pieces exist in the seed (only for goal = trophy_hunt).
    They replace filler; automatically lowered if there is not enough room."""
    display_name = "Trophy Pieces Total"
    range_start = 1
    range_end = 50
    default = 10


class TrophyPiecesPercentage(Range):
    """Percentage of the Trophy Pieces you must collect (only for goal = trophy_hunt).
    Rounded up, minimum 1. Example: 10 pieces at 70% = 7 needed."""
    display_name = "Trophy Pieces Percentage"
    range_start = 1
    range_end = 100
    default = 70


class PodiumRequired(Range):
    """How many distinct course variants must meet the configured podium position."""
    display_name = "Podium Required"
    range_start = 1
    range_end = 9
    default = 5


class PodiumPosition(Range):
    """Best finishing position that counts for the Podium goal: 1 (win) through 5."""
    display_name = "Podium Position (Top N)"
    range_start = 1
    range_end = 5
    default = 3


class FinalBossWinsRequired(Range):
    """How many OTHER course variants you must win before the final race counts
    (only for goal = final_boss). Automatically lowered if it exceeds the variants available."""
    display_name = "Final Boss Wins Required"
    range_start = 0
    range_end = 8
    default = 3


class CheckPercentageRequired(Range):
    """Percentage of your own checks you must complete (only for goal = check_percentage).
    Rounded up."""
    display_name = "Check Percentage Required"
    range_start = 10
    range_end = 100
    default = 70


class ReverseMode(Choice):
    """
    How the Reverse courses are included in the randomizer.

    - **off**: reverse courses are not part of the multiworld.
    - **single_item**: a single "Reverse Courses" item unlocks reverse mode
      for every course you already have.
    - **per_course**: each course has its own "Reverse: <course>" item.
    """
    display_name = "Reverse Mode"
    option_off = 0
    option_single_item = 1
    option_per_course = 2
    default = 1


class CarChecks(Choice):
    """
    Extra car-related checks.

    - **off**: none.
    - **per_car**: one "Finish a Race with <car>" check per car.
    - **per_course_and_car**: one check per course × car combination (many more checks).
    """
    display_name = "Car Checks"
    option_off = 0
    option_per_car = 1
    option_per_course_and_car = 2
    default = 1


class HiddenVehicles(DefaultOnToggle):
    """
    Include the Super Beginner hidden vehicles (Cat, Tank, AM2 Bus, Rocket Car)
    as locked items and, depending on `car_checks`, as checks.
    """
    display_name = "Hidden Vehicles"


class IncludeSuperBeginner(DefaultOnToggle):
    """
    Include the Super Beginner course. If disabled, the hidden vehicles are
    removed as well (they only exist on that course).
    """
    display_name = "Include Super Beginner"


class StartingCourseIncludesSuperBeginner(Toggle):
    """Allow the randomly chosen starting course to be Super Beginner."""
    display_name = "Super Beginner Can Be Starting Course"


class RandomizeTransmission(DefaultOnToggle):
    """
    Lock the transmissions (Automatic/Manual) behind items.
    If disabled, both transmissions are always available: there are no
    transmission items or checks, and `starting_transmission` /
    `transmission_checks` are ignored.
    """
    display_name = "Randomize Transmission"


class StartingTransmission(Choice):
    """
    Which transmission you start with. The other one is shuffled into the multiworld.

    - **automatic**: start with Automatic (recommended for new players).
    - **manual**: start with Manual.

    `random` also works in the YAML: Archipelago itself picks one of the two.
    """
    display_name = "Starting Transmission"
    # No "option_random": Archipelago adds the `random` keyword to every Choice
    # and refuses a manually declared one (the world could not even be imported).
    option_automatic = 0
    option_manual = 1
    default = 0


class TransmissionChecks(DefaultOnToggle):
    """
    Adds one "Finish a Race with <transmission> Transmission" check per
    transmission (2 checks). Makes the second transmission a progression item.
    """
    display_name = "Transmission Checks"

class OvertakeChecks(DefaultOnToggle):
    """Count overtakes across races for this seed and slot."""
    display_name = "Overtake Checks"


class LapChecks(DefaultOnToggle):
    """Count completed laps across races for this seed and slot."""
    display_name = "Lap Checks"


class OvertakeInterval(Range):
    """Number of 20-car blocks per check. Use 1 for every 20 cars or 2 for every 40."""
    display_name = "Overtake Interval (20-car blocks)"
    range_start = 1
    range_end = 50
    default = 1


class OvertakeLimit(Range):
    """Generate overtake milestones up to this many cars."""
    display_name = "Overtake Limit"
    range_start = 20
    range_end = 1000
    default = 1000


class LapInterval(Range):
    """Number of five-lap blocks per check. Use 1 for every 5 laps or 2 for every 10."""
    display_name = "Lap Interval (5-lap blocks)"
    range_start = 1
    range_end = 100
    default = 1


class LapLimit(Range):
    """Generate lap milestones up to this many completed laps."""
    display_name = "Lap Limit"
    range_start = 5
    range_end = 500
    default = 500


class FinishRaceChecks(DefaultOnToggle):
    """Count all completed races, including repeats, regardless of placing."""
    display_name = "Finish Races"


class FinishRaceLimit(Range):
    """Highest number of race finishes to include in the seed."""
    display_name = "Finish Race Limit"
    range_start = 1
    range_end = 100
    default = 100


class FinishRaceInterval(Range):
    """Spacing after the initial 1, 3, 5, 7 and 10 race milestones."""
    display_name = "Finish Race Interval"
    range_start = 1
    range_end = 90
    default = 5


class ScudCoinPercentage(Range):
    """
    Percentage of the filler slots that become Scud Coins (the rest are
    cosmetic filler). Scud Coins are spent in the client for hints.
    """
    display_name = "Scud Coin Percentage"
    range_start = 0
    range_end = 100
    default = 40


class CoinsPerHint(Range):
    """How many Scud Coins one hint costs."""
    display_name = "Coins Per Hint"
    range_start = 1
    range_end = 5
    default = 2


class DeathLinkShields(Range):
    """Block one incoming DeathLink during a race. Requires DeathLink at generation. Replaces up to this many remaining filler slots."""
    display_name = "DeathLink Shield Count"
    range_start = 0
    range_end = 10
    default = 0


class DoubleRewards(Range):
    """Double cumulative lap and overtake credit for one race. Requires lap or pass checks. Replaces up to this many remaining filler slots."""
    display_name = "Double Rewards Count"
    range_start = 0
    range_end = 10
    default = 0


@dataclass
class ScudRaceOptions(PerGameCommonOptions):
    death_link: DeathLink
    double_rewards: DoubleRewards
    death_link_shields: DeathLinkShields
    goal: Goal
    wins_required: WinsRequired
    trophy_pieces_total: TrophyPiecesTotal
    trophy_pieces_percentage: TrophyPiecesPercentage
    podium_required: PodiumRequired
    podium_position: PodiumPosition
    final_boss_wins_required: FinalBossWinsRequired
    check_percentage_required: CheckPercentageRequired
    reverse_mode: ReverseMode
    car_checks: CarChecks
    hidden_vehicles: HiddenVehicles
    include_super_beginner: IncludeSuperBeginner
    super_beginner_can_start: StartingCourseIncludesSuperBeginner
    randomize_transmission: RandomizeTransmission
    starting_transmission: StartingTransmission
    transmission_checks: TransmissionChecks
    overtake_checks: OvertakeChecks
    lap_checks: LapChecks
    overtake_interval: OvertakeInterval
    overtake_limit: OvertakeLimit
    lap_interval: LapInterval
    lap_limit: LapLimit
    finish_race_checks: FinishRaceChecks
    finish_race_limit: FinishRaceLimit
    finish_race_interval: FinishRaceInterval
    scud_coin_percentage: ScudCoinPercentage
    coins_per_hint: CoinsPerHint
