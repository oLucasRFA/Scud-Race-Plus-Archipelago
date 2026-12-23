"""
Scud Race Plus — APWorld for Archipelago.

Items    : courses, Reverse mode, GT cars, hidden vehicles, transmissions,
           Trophy Pieces (trophy_hunt goal) and filler (Scud Coins = hints).
Locations: course positions, finishes, cumulative overtakes and laps, plus optional
           per-car and per-transmission checks.
Client   : the desktop app (Electron) in this repository, which embeds the
           recompiled web version of the game and talks to the Archipelago server.
"""
from __future__ import annotations

import logging
import math
from itertools import groupby
from typing import Any, Callable, Dict, List, Tuple

from BaseClasses import CollectionState, Item, ItemClassification, Location, Region, Tutorial
from worlds.AutoWorld import WebWorld, World

from .data import (
    DOUBLE_REWARDS,
    DEATHLINK_SHIELD,
    COURSES, FILLER_ITEMS, FINAL_BOSS_TRANSMISSION, GAME_NAME, GT_CARS, HIDDEN_VEHICLES,
    ITEM_NAME_TO_ID, LOCATION_NAME_TO_ID, PODIUM_ITEM, REVERSE_SINGLE_ITEM, REVERSIBLE_COURSES,
    SUPER_BEGINNER, TRANSMISSIONS, TROPHY_PIECE, VICTORY_ITEM, car_item, cars_allowed_on,
    course_item, loc_car_any, loc_car_course, loc_finish, loc_first, loc_top,
    loc_transmission, loc_overtakes, loc_laps, loc_races, reverse_item, transmission_item, variant_name,
)
from .options import ScudRaceOptions

WORLD_VERSION = "1.5.0"

Rule = Callable[[CollectionState], bool]


class ScudRaceItem(Item):
    game = GAME_NAME


class ScudRaceLocation(Location):
    game = GAME_NAME


class ScudRaceWeb(WebWorld):
    theme = "grass"
    rich_text_options_doc = True
    tutorials = [
        Tutorial(
            "Multiworld Setup Guide",
            "How to set up Scud Race Plus (desktop client) to play with Archipelago.",
            "English",
            "setup_en.md",
            "setup/en",
            ["Scud Race AP contributors"],
        )
    ]


class ScudRaceWorld(World):
    """
    Scud Race Plus (Sega, 1997) is a Model 3 arcade racing game. In this
    randomizer, courses, Reverse mode, the GT cars, the Super Beginner hidden
    vehicles and the transmissions start locked and are shuffled across the
    multiworld. Finish races, reach the podium and win to send checks.
    """

    game = GAME_NAME
    web = ScudRaceWeb()
    options_dataclass = ScudRaceOptions
    options: ScudRaceOptions
    topology_present = False

    item_name_to_id = ITEM_NAME_TO_ID
    location_name_to_id = LOCATION_NAME_TO_ID

    item_name_groups = {
        "Courses": {course_item(c) for c in COURSES},
        "Reverse": {reverse_item(c) for c in REVERSIBLE_COURSES} | {REVERSE_SINGLE_ITEM},
        "Cars": {car_item(c) for c in GT_CARS},
        "Hidden Vehicles": {car_item(c) for c in HIDDEN_VEHICLES},
        "Transmissions": {transmission_item(t) for t in TRANSMISSIONS},
    }

    # Filled in generate_early / create_items
    courses: List[str]
    variants: List[Tuple[str, bool]]
    hidden_locked: bool
    starting_course: str
    starting_car: str
    starting_transmission: str | None
    transmission_randomized: bool
    trophy_total: int
    trophy_required: int
    final_variant: Tuple[str, bool]
    final_wins_required: int
    tracked_locations: List[Tuple[Location, Rule | None]]

    # ------------------------------------------------------------------ setup
    def generate_early(self) -> None:
        opts = self.options
        include_sb = bool(opts.include_super_beginner.value)

        self.courses = [c for c in COURSES if include_sb or c != SUPER_BEGINNER]
        # Hidden vehicles only make sense if Super Beginner exists.
        self.hidden_locked = include_sb and bool(opts.hidden_vehicles.value)

        self.variants = [(c, False) for c in self.courses]
        if opts.reverse_mode.value != opts.reverse_mode.option_off:
            self.variants += [(c, True) for c in REVERSIBLE_COURSES if c in self.courses]

        # Make sure the goal parameters do not exceed what the seed contains.
        goal = opts.goal
        if goal.value == goal.option_win_count:
            opts.wins_required.value = min(opts.wins_required.value, len(self.variants))
        if goal.value == goal.option_podium:
            opts.podium_required.value = min(opts.podium_required.value, len(self.variants))

        # Final Boss: Expert Reverse if Reverse exists, otherwise Expert.
        self.final_variant = ("Expert", True) if ("Expert", True) in self.variants else ("Expert", False)
        self.final_wins_required = min(opts.final_boss_wins_required.value, len(self.variants) - 1)

        # Trophy Hunt values are final only in create_items (they depend on free slots).
        self.trophy_total = 0
        self.trophy_required = 0
        self.tracked_locations = []

        start_pool = [c for c in self.courses
                      if c != SUPER_BEGINNER or opts.super_beginner_can_start.value]
        self.starting_course = self.random.choice(start_pool)
        self.starting_car = self.random.choice(GT_CARS)

        # Transmission: either fully randomized or always available.
        self.transmission_randomized = bool(opts.randomize_transmission.value)
        st = opts.starting_transmission
        if not self.transmission_randomized:
            self.starting_transmission = None
        elif st.value == st.option_manual:
            self.starting_transmission = "Manual"
        else:  # automatic (`random` in the YAML was already resolved to one of the two by Archipelago)
            self.starting_transmission = "Automatic"

        self.multiworld.push_precollected(self.create_item(course_item(self.starting_course)))
        self.multiworld.push_precollected(self.create_item(car_item(self.starting_car)))
        if self.starting_transmission:
            self.multiworld.push_precollected(
                self.create_item(transmission_item(self.starting_transmission)))

    # ------------------------------------------------------------------ items
    def _hidden_classification(self) -> ItemClassification:
        # Hidden vehicles only gate checks when car checks are enabled.
        if self.options.car_checks.value != self.options.car_checks.option_off:
            return ItemClassification.progression
        return ItemClassification.useful

    def _transmission_classification(self) -> ItemClassification:
        # The second transmission only gates checks when transmission checks are on.
        if self.options.transmission_checks.value:
            return ItemClassification.progression
        return ItemClassification.useful

    def create_item(self, name: str) -> ScudRaceItem:
        if name == VICTORY_ITEM:
            # Victory is the internal completion event. Podium is a separate,
            # coded progression item awarded by checked Top 3 locations.
            return ScudRaceItem(name, ItemClassification.progression, None, self.player)
        if name == TROPHY_PIECE:
            # Skip progression balancing: pieces are numerous and only needed for the goal.
            return ScudRaceItem(name, ItemClassification.progression_skip_balancing,
                                self.item_name_to_id[name], self.player)
        if name == DEATHLINK_SHIELD:
            return ScudRaceItem(name, ItemClassification.useful, self.item_name_to_id[name], self.player)
        if name == DOUBLE_REWARDS:
            return ScudRaceItem(name, ItemClassification.useful, self.item_name_to_id[name], self.player)
        if name in FILLER_ITEMS:
            cls = ItemClassification.filler
        elif name in self.item_name_groups["Hidden Vehicles"]:
            cls = self._hidden_classification()
        elif name in self.item_name_groups["Transmissions"]:
            cls = self._transmission_classification()
        else:
            cls = ItemClassification.progression
        return ScudRaceItem(name, cls, self.item_name_to_id[name], self.player)

    def get_filler_item_name(self) -> str:
        # Scud Coins (hint currency) make up `scud_coin_percentage`% of the filler.
        if self.random.randint(1, 100) <= self.options.scud_coin_percentage.value:
            return "Scud Coin"
        return self.random.choice([f for f in FILLER_ITEMS if f != "Scud Coin"])

    def _pool_item_names(self) -> List[str]:
        names = [course_item(c) for c in self.courses if c != self.starting_course]

        mode = self.options.reverse_mode
        if mode.value == mode.option_single_item:
            names.append(REVERSE_SINGLE_ITEM)
        elif mode.value == mode.option_per_course:
            names += [reverse_item(c) for c in REVERSIBLE_COURSES if c in self.courses]

        names += [car_item(c) for c in GT_CARS if c != self.starting_car]
        if self.hidden_locked:
            names += [car_item(c) for c in HIDDEN_VEHICLES]
        if self.transmission_randomized:
            names += [transmission_item(t) for t in TRANSMISSIONS if t != self.starting_transmission]
        return names

    def create_items(self) -> None:
        names = self._pool_item_names()
        open_slots = len(self.multiworld.get_unfilled_locations(self.player))
        if len(names) > open_slots:
            raise Exception(
                f"[{GAME_NAME}] {self.player_name}: {len(names)} items for "
                f"{open_slots} locations. Enable more checks (car_checks/reverse_mode)."
            )
        free = open_slots - len(names)

        # Trophy Hunt: pieces replace filler slots.
        if self.options.goal.value == self.options.goal.option_trophy_hunt:
            requested = self.options.trophy_pieces_total.value
            self.trophy_total = min(requested, free)
            if self.trophy_total < 1:
                raise Exception(f"[{GAME_NAME}] {self.player_name}: no room for Trophy Pieces. "
                                f"Enable more checks (car_checks/reverse_mode).")
            if self.trophy_total < requested:
                logging.warning(f"[{GAME_NAME}] {self.player_name}: trophy_pieces_total lowered "
                                f"from {requested} to {self.trophy_total} (not enough free locations).")
            pct = self.options.trophy_pieces_percentage.value
            self.trophy_required = max(1, math.ceil(self.trophy_total * pct / 100))
            names += [TROPHY_PIECE] * self.trophy_total
            free -= self.trophy_total

        self.death_link_shields = 0
        if self.options.death_link.value:
            self.death_link_shields = min(self.options.death_link_shields.value, free)
            names += [DEATHLINK_SHIELD] * self.death_link_shields
            free -= self.death_link_shields

        self.double_rewards = 0
        if self.options.lap_checks.value or self.options.overtake_checks.value:
            self.double_rewards = min(self.options.double_rewards.value, free)
            names += [DOUBLE_REWARDS] * self.double_rewards
            free -= self.double_rewards

        pool = [self.create_item(n) for n in names]
        # Pad the remaining locations with filler.
        pool += [self.create_item(self.get_filler_item_name()) for _ in range(free)]
        self.multiworld.itempool += pool

    # ------------------------------------------------------------------ logic
    def _has_reverse(self, state: CollectionState, course: str) -> bool:
        mode = self.options.reverse_mode
        if mode.value == mode.option_single_item:
            return state.has(REVERSE_SINGLE_ITEM, self.player)
        if mode.value == mode.option_per_course:
            return state.has(reverse_item(course), self.player)
        return False

    def _has_vehicle_for(self, state: CollectionState, course: str) -> bool:
        if state.has_any(self.item_name_groups["Cars"], self.player):
            return True
        if course == SUPER_BEGINNER:
            if not self.hidden_locked:
                return True  # hidden vehicles are freely available
            return state.has_any(self.item_name_groups["Hidden Vehicles"], self.player)
        return False

    def _has_transmission(self, state: CollectionState) -> bool:
        if not self.transmission_randomized:
            return True  # both transmissions are always available
        return state.has_any(self.item_name_groups["Transmissions"], self.player)

    def _can_drive(self, state: CollectionState, course: str, reverse: bool) -> bool:
        # A race needs: the course (+ Reverse if needed), a vehicle and a transmission.
        if not self._has_transmission(state):
            return False
        if not state.has(course_item(course), self.player):
            return False
        if reverse and not self._has_reverse(state, course):
            return False
        return self._has_vehicle_for(state, course)

    def _make_drive_rule(self, course: str, reverse: bool) -> Rule:
        return lambda state: self._can_drive(state, course, reverse)

    def _add_location(self, region: Region, name: str, rule: Rule | None = None) -> None:
        loc = ScudRaceLocation(self.player, name, self.location_name_to_id[name], region)
        if rule is not None:
            loc.access_rule = rule
        region.locations.append(loc)
        # Remember the entrance rule of the region (all regions hang off Menu).
        self.tracked_locations.append((loc, self._entrance_rules.get(region.name)))

    def _overtakes(self) -> range:
        step = 20 * self.options.overtake_interval.value
        return range(step, self.options.overtake_limit.value + 1, step)

    def _finishes(self) -> List[int]:
        if not self.options.finish_race_checks.value:
            return []
        limit = self.options.finish_race_limit.value
        return [n for n in (1, 3, 5, 7) if n <= limit] + list(
            range(10, limit + 1, self.options.finish_race_interval.value))

    def _laps(self) -> range:
        step = 5 * self.options.lap_interval.value
        return range(step, self.options.lap_limit.value + 1, step)

    def create_regions(self) -> None:
        menu = Region("Menu", self.player, self.multiworld)
        self.multiworld.regions.append(menu)
        self._entrance_rules: Dict[str, Rule] = {}

        car_mode = self.options.car_checks
        per_course_and_car = car_mode.value == car_mode.option_per_course_and_car

        # One region per course variant, reachable from the menu when drivable.
        for course, rev in self.variants:
            vname = variant_name(course, rev)
            region = Region(vname, self.player, self.multiworld)
            self.multiworld.regions.append(region)
            drive_rule = self._make_drive_rule(course, rev)
            self._entrance_rules[vname] = drive_rule
            menu.connect(region, f"Select {vname}", drive_rule)

            self._add_location(region, loc_finish(vname))
            for rank in (20, 15, 10, 5, 4, 3, 2):
                self._add_location(region, loc_top(vname, rank))
            self._add_location(region, loc_first(vname))
            if self.options.goal.value == self.options.goal.option_podium:
                threshold = self.options.podium_position.value
                target = loc_first(vname) if threshold == 1 else loc_top(vname, threshold)
                self.multiworld.get_location(target, self.player).place_locked_item(
                    self.create_item(PODIUM_ITEM))

            if per_course_and_car:
                for car in cars_allowed_on(course):
                    if car in HIDDEN_VEHICLES and not self.hidden_locked:
                        continue
                    item = car_item(car)
                    self._add_location(region, loc_car_course(vname, car),
                                       lambda state, i=item: state.has(i, self.player))

        if car_mode.value == car_mode.option_per_car:
            for car in GT_CARS:
                item = car_item(car)
                # The starting course is always unlocked, so having the car is enough.
                self._add_location(menu, loc_car_any(car),
                                   lambda state, i=item: state.has(i, self.player))
            if self.hidden_locked:
                for car in HIDDEN_VEHICLES:
                    item = car_item(car)
                    self._add_location(
                        menu, loc_car_any(car),
                        lambda state, i=item: state.has_all([i, course_item(SUPER_BEGINNER)], self.player))

        if self.transmission_randomized and self.options.transmission_checks.value:
            for t in TRANSMISSIONS:
                item = transmission_item(t)
                # Starting course + car are always available, so the transmission is enough.
                self._add_location(menu, loc_transmission(t),
                                   lambda state, i=item: state.has(i, self.player))

        # Use the same thresholds for the location pool and the connected client.
        if self.options.overtake_checks.value:
            for count in self._overtakes():
                self._add_location(menu, loc_overtakes(count))
        for count in self._finishes():
            self._add_location(menu, loc_races(count))
        if self.options.lap_checks.value:
            for count in self._laps():
                self._add_location(menu, loc_laps(count))

        # Victory event
        victory = ScudRaceLocation(self.player, "Champion", None, menu)
        victory.place_locked_item(self.create_item(VICTORY_ITEM))
        victory.access_rule = self._goal_rule()
        menu.locations.append(victory)
        self.multiworld.completion_condition[self.player] = \
            lambda state: state.has(VICTORY_ITEM, self.player)

    def _count_drivable(self, state: CollectionState, variants: List[Tuple[str, bool]]) -> int:
        return sum(1 for c, r in variants if self._can_drive(state, c, r))

    def _goal_rule(self) -> Rule:
        goal = self.options.goal
        variants = list(self.variants)

        if goal.value == goal.option_win_all_courses:
            courses = list(self.courses)
            return lambda state: all(self._can_drive(state, c, False) for c in courses)

        if goal.value == goal.option_win_count:
            needed = self.options.wins_required.value
            return lambda state: self._count_drivable(state, variants) >= needed

        if goal.value == goal.option_trophy_hunt:
            # trophy_required is set later in create_items; read it lazily.
            return lambda state: state.has(TROPHY_PIECE, self.player, self.trophy_required)

        if goal.value == goal.option_grand_slam:
            return lambda state: all(self._can_drive(state, c, r) for c, r in variants)

        if goal.value == goal.option_podium:
            needed = self.options.podium_required.value
            return lambda state: state.has(PODIUM_ITEM, self.player, needed)

        if goal.value == goal.option_final_boss:
            final = self.final_variant
            others = [v for v in variants if v != final]
            needed = self.final_wins_required
            manual = transmission_item(FINAL_BOSS_TRANSMISSION)

            def final_rule(state: CollectionState) -> bool:
                if not self._can_drive(state, *final):
                    return False
                if self.transmission_randomized and not state.has(manual, self.player):
                    return False
                return self._count_drivable(state, others) >= needed
            return final_rule

        # Locations are registered together by region. Test the shared entrance
        # once per region and state, keeping each location's own rule live.
        pct = self.options.check_percentage_required.value
        needed = math.ceil(len(self.tracked_locations) * pct / 100)
        regions = [(entrance, [loc for loc, _ in group])
                   for entrance, group in groupby(self.tracked_locations, key=lambda pair: pair[1])]

        def percentage_rule(state: CollectionState) -> bool:
            reachable = 0
            for entrance, locations in regions:
                if entrance is not None and not entrance(state):
                    continue
                for loc in locations:
                    if loc.access_rule(state):
                        reachable += 1
                        if reachable >= needed:
                            return True
            return reachable >= needed
        return percentage_rule

    # ------------------------------------------------------------------ output
    def _hint_targets(self) -> List[Dict[str, Any]]:
        """
        Where this player's progression items ended up (any world).
        fill_slot_data runs after the fill, so placements are final here.
        The client spends Scud Coins to reveal these, one at a time.
        """
        targets = []
        for loc in self.multiworld.get_locations():
            item = loc.item
            if (item is None or item.player != self.player or item.code is None
                    or loc.address is None
                    or ItemClassification.progression not in item.classification):
                continue
            targets.append({"item": item.name, "player": loc.player, "location": loc.address})
        return targets

    def fill_slot_data(self) -> Dict[str, Any]:
        # Everything the client needs to apply locks and compute the goal.
        return {
            "world_version": WORLD_VERSION,
            "death_link_shields": getattr(self, "death_link_shields", 0),
            "double_rewards": getattr(self, "double_rewards", 0),
            "death_link": bool(self.options.death_link.value),
            "goal": self.options.goal.current_key,
            "wins_required": self.options.wins_required.value,
            "podium_required": self.options.podium_required.value,
            "podium_position": self.options.podium_position.value,
            "trophy_pieces_total": self.trophy_total,
            "trophy_pieces_required": self.trophy_required,
            "check_percentage_required": self.options.check_percentage_required.value,
            "final_boss": {
                "variant": variant_name(*self.final_variant),
                "transmission": FINAL_BOSS_TRANSMISSION,
                "wins_required": self.final_wins_required,
            },
            "reverse_mode": self.options.reverse_mode.current_key,
            "car_checks": self.options.car_checks.current_key,
            "hidden_locked": self.hidden_locked,
            "courses": self.courses,
            "variants": [variant_name(c, r) for c, r in self.variants],
            "starting_course": self.starting_course,
            "starting_car": self.starting_car,
            "starting_transmission": self.starting_transmission,
            "transmission_randomized": self.transmission_randomized,
            "transmission_checks": self.transmission_randomized
                                   and bool(self.options.transmission_checks.value),
            "overtake_checks": bool(self.options.overtake_checks.value),
            "finish_race_milestones": self._finishes(),
            "lap_checks": bool(self.options.lap_checks.value),
            "overtake_milestones": list(self._overtakes()) if self.options.overtake_checks.value else [],
            "lap_milestones": list(self._laps()) if self.options.lap_checks.value else [],
            "coins_per_hint": self.options.coins_per_hint.value,
            "hint_targets": self._hint_targets(),
        }
