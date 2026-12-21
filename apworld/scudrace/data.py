"""
Static Scud Race Plus data for Archipelago.

IMPORTANT: this module intentionally does NOT import anything from Archipelago.
That way it can be loaded on its own by `tools/check_names.py`, which compares
these names against the client's (`client/src/overlay/ap-data.js`).
If you change any name here, change it in the JS file as well and run:

    python tools/check_names.py
"""
from __future__ import annotations

from typing import Dict, List

GAME_NAME = "Scud Race Plus"

# Base ID. Must be unique among all Archipelago games.
# IDs must NEVER change after release (it breaks existing seeds).
BASE_ID = 0x5C0D_0000  # 96_534_528

# ---------------------------------------------------------------------------
# Game content
# ---------------------------------------------------------------------------
# Base courses. Scud Race Plus added "Super Beginner" (an oval inside a toy
# room) and the ability to race the 4 original courses in reverse.
COURSES: List[str] = [
    "Beginner (Day)",
    "Beginner (Night)",
    "Medium",
    "Expert",
    "Super Beginner",
]

# Courses that have a Reverse version (Super Beginner always runs forward).
REVERSIBLE_COURSES: List[str] = [
    "Beginner (Day)",
    "Beginner (Night)",
    "Medium",
    "Expert",
]

SUPER_BEGINNER = "Super Beginner"

# GT cars (selectable on any course).
GT_CARS: List[str] = [
    "Porsche 911 GT2",
    "Ferrari F40",
    "Dodge Viper GTS-R",
    "McLaren F1 GTR",
]

# Hidden vehicles: in arcade rules only selectable on Super Beginner
# (by holding Start on the selection screen).
HIDDEN_VEHICLES: List[str] = [
    "Cat",
    "Tank",
    "AM2 Bus",
    "Rocket Car",
]

FILLER_ITEMS: List[str] = [
    "Scud Coin",
    "Pit Crew Cheer",
    "Checkered Flag Sticker",
]

# Gearbox types chosen on the selection screen.
TRANSMISSIONS: List[str] = [
    "Automatic",
    "Manual",
]

TROPHY_PIECE = "Trophy Piece"
PODIUM_ITEM = "Podium"

# Cosmetic paint unlocks are appended to the item table to preserve every
# previously released item ID.
PAINT_SCHEMES: List[str] = [
    "Azure Blue", "Racing Red", "Golden Yellow", "Emerald Green",
    "Midnight Black", "Pearl White", "Royal Violet", "Carbon Silver",
]


def paint_item(scheme: str) -> str:
    return f"Paint Scheme: {scheme}"

# Final Boss goal: the last race must be won with this transmission.
FINAL_BOSS_TRANSMISSION = "Manual"

VICTORY_ITEM = "Victory"
REVERSE_SINGLE_ITEM = "Reverse Courses"


# ---------------------------------------------------------------------------
# Name builders (keep IDENTICAL to the ones in ap-data.js)
# ---------------------------------------------------------------------------
def course_item(course: str) -> str:
    return f"Course: {course}"


def reverse_item(course: str) -> str:
    return f"Reverse: {course}"


def car_item(car: str) -> str:
    if car in HIDDEN_VEHICLES:
        return f"Hidden Vehicle: {car}"
    return f"Car: {car}"


def transmission_item(transmission: str) -> str:
    return f"Transmission: {transmission}"


def variant_name(course: str, reverse: bool) -> str:
    """Name of a course 'variant', e.g. 'Medium' or 'Medium Reverse'."""
    return f"{course} Reverse" if reverse else course


def loc_finish(variant: str) -> str:
    return f"{variant}: Finish the Race"


def loc_top(variant: str, rank: int) -> str:
    return f"{variant}: Top {rank}"


def loc_top3(variant: str) -> str:
    return f"{variant}: Top 3"


def loc_first(variant: str) -> str:
    return f"{variant}: 1st Place"


def loc_car_any(car: str) -> str:
    return f"Finish a Race with {car}"


def loc_car_course(variant: str, car: str) -> str:
    return f"{variant}: Finish with {car}"


def loc_transmission(transmission: str) -> str:
    return f"Finish a Race with {transmission} Transmission"


def loc_overtakes(count: int) -> str:
    return f"Overtake {count} " + ("Car" if count == 1 else "Cars")


def loc_races(count: int) -> str:
    return f"Finish {count} Race" + ("" if count == 1 else "s")


def loc_laps(count: int) -> str:
    return f"Complete {count} Laps"


# ---------------------------------------------------------------------------
# Full tables (every possible combination, regardless of options).
# Archipelago requires item_name_to_id / location_name_to_id to contain
# ALL possible names. The ORDER defines the IDs: only ever append.
# ---------------------------------------------------------------------------
def all_variants() -> List[str]:
    variants = [variant_name(c, False) for c in COURSES]
    variants += [variant_name(c, True) for c in REVERSIBLE_COURSES]
    return variants


def cars_allowed_on(course: str) -> List[str]:
    """Cars that can race on a course (hidden vehicles only on Super Beginner)."""
    if course == SUPER_BEGINNER:
        return GT_CARS + HIDDEN_VEHICLES
    return list(GT_CARS)


def all_item_names() -> List[str]:
    names: List[str] = []
    names += [course_item(c) for c in COURSES]
    names += [reverse_item(c) for c in REVERSIBLE_COURSES]
    names.append(REVERSE_SINGLE_ITEM)
    names += [car_item(c) for c in GT_CARS]
    names += [car_item(c) for c in HIDDEN_VEHICLES]
    names += FILLER_ITEMS
    # Added in 0.2.0.
    names += [transmission_item(t) for t in TRANSMISSIONS]
    # Added in 0.4.0.
    names.append(TROPHY_PIECE)
    # Added in 1.1.1: awarded by the configured Podium goal position location.
    names.append(PODIUM_ITEM)
    # Added in 1.5.0: optional cosmetic unlocks, appended to preserve old IDs.
    names += [paint_item(s) for s in PAINT_SCHEMES]
    return names


def all_location_names() -> List[str]:
    names: List[str] = []
    for c in COURSES:
        for rev in (False, True):
            if rev and c not in REVERSIBLE_COURSES:
                continue
            v = variant_name(c, rev)
            names += [loc_finish(v), loc_top3(v), loc_first(v)]
    names += [loc_car_any(car) for car in GT_CARS + HIDDEN_VEHICLES]
    for c in COURSES:
        for rev in (False, True):
            if rev and c not in REVERSIBLE_COURSES:
                continue
            v = variant_name(c, rev)
            names += [loc_car_course(v, car) for car in cars_allowed_on(c)]
    # Added in 0.2.0.
    names += [loc_transmission(t) for t in TRANSMISSIONS]
    # New IDs are appended to preserve every previously generated seed.
    names += [loc_overtakes(n) for n in range(1, 8)]
    names += [loc_laps(n) for n in range(1, 6)]
    # The existing 5-lap location keeps its original ID.
    names += [loc_overtakes(n) for n in range(20, 1001, 20)]
    names += [loc_laps(n) for n in range(10, 501, 5)]
    names += [loc_top(v, rank) for v in all_variants() for rank in (20, 15, 10, 5, 4, 2)]
    names += [loc_races(n) for n in [1, 3, 5, 7, *range(10, 101)]]
    return names


ITEM_NAME_TO_ID: Dict[str, int] = {
    name: BASE_ID + i for i, name in enumerate(all_item_names())
}
LOCATION_NAME_TO_ID: Dict[str, int] = {
    name: BASE_ID + i for i, name in enumerate(all_location_names())
}
