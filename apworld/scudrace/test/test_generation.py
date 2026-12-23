"""Generation tests. Run from the Archipelago root:

    python -m pytest worlds/scudrace/test
"""
from BaseClasses import CollectionState, ItemClassification

from . import ScudRaceTestBase
from ..data import GT_CARS, HIDDEN_VEHICLES, TRANSMISSIONS, car_item, transmission_item, variant_name


class TestDefault(ScudRaceTestBase):
    def test_death_link_off(self) -> None:
        self.assertFalse(self.multiworld.worlds[self.player].fill_slot_data()["death_link"])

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
    options = {"reverse_mode": "off", "car_checks": "off", "include_super_beginner": False,
               "overtake_checks": False, "lap_checks": False, "finish_race_checks": False}

    def test_finishes_disabled(self):
        self.assertEqual(self.world.fill_slot_data()["finish_race_milestones"], [])

    def test_no_hidden_items(self) -> None:
        pool = {i.name for i in self.multiworld.itempool if i.player == self.player}
        for car in HIDDEN_VEHICLES:
            self.assertNotIn(car_item(car), pool)


class TestMaximal(ScudRaceTestBase):
    options = {"reverse_mode": "per_course", "car_checks": "per_course_and_car",
               "goal": "win_count", "wins_required": 9, "death_link": True}

    def test_death_link_on(self) -> None:
        self.assertTrue(self.multiworld.worlds[self.player].fill_slot_data()["death_link"])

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
               "reverse_mode": "off", "car_checks": "off", "include_super_beginner": False,
               "overtake_checks": False, "lap_checks": False, "finish_race_checks": False}

    def test_total_lowered(self) -> None:
        self.assertLess(self.world.trophy_total, 50)
        self.assertGreaterEqual(self.world.trophy_total, 1)
        pieces = [item for item in self.multiworld.itempool
                  if item.player == self.player and item.name == "Trophy Piece"]
        self.assertEqual(len(pieces), self.world.trophy_total)


class TestGrandSlam(ScudRaceTestBase):
    options = {"goal": "grand_slam", "reverse_mode": "per_course"}


class TestPodium(ScudRaceTestBase):
    options = {"goal": "podium", "podium_required": 5}

    def test_top3_locations_hold_podium_progression_items(self) -> None:
        for course, reverse in self.world.variants:
            variant = variant_name(course, reverse)
            location = self.multiworld.get_location(f"{variant}: Top 3", self.player)
            self.assertIsNotNone(location.item)
            self.assertEqual(location.item.name, "Podium")
            self.assertIsNotNone(location.item.code)
            self.assertIn(ItemClassification.progression, location.item.classification)
        pool_names = [item.name for item in self.multiworld.itempool if item.player == self.player]
        self.assertNotIn("Podium", pool_names)

    def test_goal_requires_distinct_podium_events(self) -> None:
        state = CollectionState(self.multiworld)
        rule = self.world._goal_rule()
        self.assertFalse(rule(state))
        for _ in range(4):
            state.collect(self.world.create_item("Podium"), True)
        self.assertFalse(rule(state))
        state.collect(self.world.create_item("Podium"), True)
        self.assertTrue(rule(state))


class TestPodiumTopFive(ScudRaceTestBase):
    options = {"goal": "podium", "podium_required": 4, "podium_position": 5}

    def test_top_five_locations_hold_podium_items(self) -> None:
        for course, reverse in self.world.variants:
            variant = variant_name(course, reverse)
            location = self.multiworld.get_location(f"{variant}: Top 5", self.player)
            self.assertEqual(location.item.name, "Podium")
            top_three = self.multiworld.get_location(f"{variant}: Top 3", self.player)
            self.assertTrue(top_three.item is None or top_three.item.name != "Podium",
                            "Top 5 mode must not keep the progression event attached to Top 3")

    def test_slot_data_exposes_custom_position(self) -> None:
        self.assertEqual(self.world.fill_slot_data()["podium_position"], 5)


class TestPodiumTopOne(ScudRaceTestBase):
    options = {"goal": "podium", "podium_required": 3, "podium_position": 1}

    def test_first_place_locations_hold_podium_items(self) -> None:
        for course, reverse in self.world.variants:
            variant = variant_name(course, reverse)
            location = self.multiworld.get_location(f"{variant}: 1st Place", self.player)
            self.assertEqual(location.item.name, "Podium")


class TestPodiumTopTwo(ScudRaceTestBase):
    options = {"goal": "podium", "podium_required": 3, "podium_position": 2}

    def test_top_two_locations_hold_podium_items(self) -> None:
        for course, reverse in self.world.variants:
            variant = variant_name(course, reverse)
            location = self.multiworld.get_location(f"{variant}: Top 2", self.player)
            self.assertEqual(location.item.name, "Podium")


class TestPodiumTopFour(ScudRaceTestBase):
    options = {"goal": "podium", "podium_required": 3, "podium_position": 4}

    def test_top_four_locations_hold_podium_items(self) -> None:
        for course, reverse in self.world.variants:
            variant = variant_name(course, reverse)
            location = self.multiworld.get_location(f"{variant}: Top 4", self.player)
            self.assertEqual(location.item.name, "Podium")


class TestFinalBoss(ScudRaceTestBase):
    options = {"goal": "final_boss", "final_boss_wins_required": 8}

    def test_final_is_expert_reverse(self) -> None:
        self.assertEqual(self.world.final_variant, ("Expert", True))


class TestCheckPercentage(ScudRaceTestBase):
    options = {"goal": "check_percentage", "check_percentage_required": 100}

    def test_reachability_matches_individual_checks(self) -> None:
        state = CollectionState(self.multiworld)
        rule = self.world._goal_rule()
        for item in self.multiworld.itempool:
            if item.player != self.player:
                continue
            expected = all((entry is None or entry(state)) and loc.access_rule(state)
                           for loc, entry in self.world.tracked_locations)
            self.assertEqual(rule(state), expected)
            state.collect(item, True)
        self.assertTrue(rule(state))


class TestProgressDefaults(ScudRaceTestBase):
    def test_finish_series(self):
        expected = [1, 3, 5, 7, *range(10, 101, 5)]
        self.assertEqual(self.world.fill_slot_data()["finish_race_milestones"], expected)
        names = {loc.name for loc in self.multiworld.get_locations(self.player)}
        self.assertIn("Finish 1 Race", names)
        for n in expected[1:]:
            self.assertIn(f"Finish {n} Races", names)

    def test_thresholds(self):
        names = {loc.name for loc in self.multiworld.get_locations(self.player)}
        self.assertEqual({f"Overtake {n} Cars" for n in range(20, 1001, 20)},
                         {name for name in names if name.startswith("Overtake ")})
        self.assertEqual({f"Complete {n} Laps" for n in range(5, 501, 5)},
                         {name for name in names if name.startswith("Complete ")})
        for variant in self.world.fill_slot_data()["variants"]:
            for rank in (20, 15, 10, 5, 3):
                self.assertIn(f"{variant}: Top {rank}", names)
            self.assertIn(f"{variant}: 1st Place", names)


class TestCustomProgress(ScudRaceTestBase):
    options = {"overtake_interval": 2, "overtake_limit": 101, "lap_interval": 3, "lap_limit": 31,
               "finish_race_interval": 8, "finish_race_limit": 27}

    def test_custom_thresholds(self):
        data = self.world.fill_slot_data()
        self.assertEqual(data["overtake_milestones"], [40, 80])
        self.assertEqual(data["finish_race_milestones"], [1, 3, 5, 7, 10, 18, 26])
        self.assertEqual(data["lap_milestones"], [15, 30])
        names = {loc.name for loc in self.multiworld.get_locations(self.player)}
        self.assertIn("Overtake 80 Cars", names)
        self.assertNotIn("Overtake 20 Cars", names)
        self.assertIn("Complete 30 Laps", names)
        self.assertNotIn("Complete 5 Laps", names)


class TestDeathLinkShields(ScudRaceTestBase):
    options = {"death_link": True, "death_link_shields": 2}

    def test_optional_power(self):
        items = [i for i in self.multiworld.itempool if i.player == self.player and i.name == "DeathLink Shield"]
        self.assertEqual(len(items), 2)
        self.assertEqual(self.world.fill_slot_data()["death_link_shields"], 2)
        self.assertTrue(all(i.classification == ItemClassification.useful for i in items))


class TestDoubleRewards(ScudRaceTestBase):
    options = {"death_link": True, "double_rewards": 2}

    def test_optional_power(self):
        items = [i for i in self.multiworld.itempool if i.player == self.player and i.name == "Double Rewards"]
        self.assertEqual(len(items), 2)
        self.assertEqual(self.world.fill_slot_data()["double_rewards"], 2)
        self.assertTrue(all(i.classification == ItemClassification.useful for i in items))
