"""Generation tests. Run from the Archipelago root:

    python -m pytest worlds/scudrace/test
"""
from . import ScudRaceTestBase
from ..data import GT_CARS, HIDDEN_VEHICLES, TRANSMISSIONS, car_item, transmission_item


class TestDefault(ScudRaceTestBase):
    def test_starting_inventory(self) -> None:
        # Exactly one course, one GT car and one transmission at the start.
        precollected = [i.name for i in self.multiworld.precollected_items[self.player]]
        self.assertEqual(sum(1 for n in precollected if n.startswith("Course: ")), 1)
        self.assertEqual(sum(1 for n in precollected if n.startswith("Car: ")), 1)
        self.assertEqual(sum(1 for n in precollected if n.startswith("Transmission: ")), 1)

    def test_default_starts_automatic(self) -> None:
        precollected = [i.name for i in self.multiworld.precollected_items[self.player]]
        self.assertIn(transmission_item("Automatic"), precollected)
        pool = {i.name for i in self.multiworld.itempool if i.player == self.player}
        self.assertIn(transmission_item("Manual"), pool)

    def test_hidden_vehicles_in_pool(self) -> None:
        pool = {i.name for i in self.multiworld.itempool if i.player == self.player}
        for car in HIDDEN_VEHICLES:
            self.assertIn(car_item(car), pool)


class TestMinimal(ScudRaceTestBase):
    options = {"reverse_mode": "off", "car_checks": "off", "include_super_beginner": False}

    def test_no_hidden_items(self) -> None:
        pool = {i.name for i in self.multiworld.itempool if i.player == self.player}
        for car in HIDDEN_VEHICLES:
            self.assertNotIn(car_item(car), pool)


class TestMaximal(ScudRaceTestBase):
    options = {"reverse_mode": "per_course", "car_checks": "per_course_and_car",
               "goal": "win_count", "wins_required": 9}

    def test_all_gt_cars_somewhere(self) -> None:
        names = {i.name for i in self.multiworld.itempool if i.player == self.player}
        names |= {i.name for i in self.multiworld.precollected_items[self.player]}
        for car in GT_CARS:
            self.assertIn(car_item(car), names)


class TestManualStart(ScudRaceTestBase):
    options = {"starting_transmission": "manual", "transmission_checks": True}

    def test_both_transmissions_exist(self) -> None:
        names = {i.name for i in self.multiworld.itempool if i.player == self.player}
        names |= {i.name for i in self.multiworld.precollected_items[self.player]}
        for t in TRANSMISSIONS:
            self.assertIn(transmission_item(t), names)


class TestRandomStart(ScudRaceTestBase):
    """`random` is a keyword Archipelago adds to every Choice; the option must not declare its own."""
    options = {"starting_transmission": "random"}

    def test_starts_with_exactly_one_transmission(self) -> None:
        precollected = [i.name for i in self.multiworld.precollected_items[self.player]]
        self.assertEqual(sum(1 for n in precollected if n.startswith("Transmission: ")), 1)

    def test_option_does_not_declare_random(self) -> None:
        from ..options import StartingTransmission
        self.assertFalse(hasattr(StartingTransmission, "option_random"))


class TestTransmissionOff(ScudRaceTestBase):
    options = {"randomize_transmission": False}

    def test_no_transmission_items(self) -> None:
        names = {i.name for i in self.multiworld.itempool if i.player == self.player}
        names |= {i.name for i in self.multiworld.precollected_items[self.player]}
        for t in TRANSMISSIONS:
            self.assertNotIn(transmission_item(t), names)


class TestAllCoins(ScudRaceTestBase):
    options = {"scud_coin_percentage": 100}

    def test_filler_is_coins(self) -> None:
        filler = [i.name for i in self.multiworld.itempool
                  if i.player == self.player and i.name in ("Pit Crew Cheer", "Checkered Flag Sticker")]
        self.assertEqual(filler, [])


class TestTrophyHunt(ScudRaceTestBase):
    options = {"goal": "trophy_hunt", "trophy_pieces_total": 10, "trophy_pieces_percentage": 70}

    def test_pieces_in_pool(self) -> None:
        pieces = [i for i in self.multiworld.itempool
                  if i.player == self.player and i.name == "Trophy Piece"]
        self.assertEqual(len(pieces), 10)
        self.assertEqual(self.world.trophy_required, 7)


class TestTrophyHuntClamped(ScudRaceTestBase):
    options = {"goal": "trophy_hunt", "trophy_pieces_total": 50,
               "reverse_mode": "off", "car_checks": "off", "include_super_beginner": False}

    def test_total_lowered(self) -> None:
        self.assertLess(self.world.trophy_total, 50)
        self.assertGreaterEqual(self.world.trophy_total, 1)


class TestGrandSlam(ScudRaceTestBase):
    options = {"goal": "grand_slam", "reverse_mode": "per_course"}


class TestPodium(ScudRaceTestBase):
    options = {"goal": "podium", "podium_required": 9}


class TestFinalBoss(ScudRaceTestBase):
    options = {"goal": "final_boss", "final_boss_wins_required": 8}

    def test_final_is_expert_reverse(self) -> None:
        self.assertEqual(self.world.final_variant, ("Expert", True))


class TestCheckPercentage(ScudRaceTestBase):
    options = {"goal": "check_percentage", "check_percentage_required": 100}
