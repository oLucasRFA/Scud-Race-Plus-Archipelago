'use strict';
// A static YAML template cannot react to edits. Build a fresh player file
// with just the goal-specific ranges that the selected goal consumes.
window.ScudAP.serializeYaml = (slot, values) => {
  const normalized = { ...values };
  if (normalized.goal === 'podium') {
    const position = Number(normalized.podium_position);
    normalized.podium_position = Number.isInteger(position) ? Math.max(1, Math.min(5, position)) : 3;
  }
  const lines = ['name: ' + JSON.stringify(String(slot).trim()), 'game: Scud Race Plus', 'Scud Race Plus:'];
  for (const [name, value] of Object.entries(normalized)) {
    if (value === undefined || value === null) continue;
    lines.push('  ' + name + ': ' + JSON.stringify(value));
  }
  return lines.join('\n') + '\n';
};
window.ScudAP.mountYaml = form => {
  const groups = {
    'Victory': {
      goal: ['win_all_courses','win_count','trophy_hunt','grand_slam','podium','final_boss','check_percentage'],
      wins_required: [4,1,9,'win_count'],
      trophy_pieces_total: [10,1,50,'trophy_hunt'],
      trophy_pieces_percentage: [70,1,100,'trophy_hunt'],
      podium_required: [5,1,9,'podium'],
      podium_position: [3,1,5,'podium'],
      final_boss_wins_required: [3,0,8,'final_boss'],
      check_percentage_required: [70,10,100,'check_percentage'],
    },
    'Starting grid': {
      reverse_mode: ['single_item','per_course','off'],
      include_super_beginner: true, super_beginner_can_start: false, hidden_vehicles: true,
      car_checks: ['per_car','per_course_and_car','off'], randomize_transmission: true,
      starting_transmission: ['automatic','manual','random'], transmission_checks: true,
    },
    'Milestones': {
      finish_race_checks: true, finish_race_limit: [100,1,100], finish_race_interval: [5,1,90],
      overtake_checks: true, overtake_limit: [1000,20,1000], overtake_interval: [1,1,50],
      lap_checks: true, lap_limit: [500,5,500], lap_interval: [1,1,100],
    },
    'Multiworld': { double_rewards:[0,0,10], death_link_shields:[0,0,10], scud_coin_percentage:[40,0,100], coins_per_hint:[2,1,5], death_link:false },
  };
  const presets = {
    balanced: { goal:'win_count', wins_required:4, reverse_mode:'single_item', car_checks:'per_car',
      include_super_beginner:true, hidden_vehicles:true, randomize_transmission:true,
      starting_transmission:'automatic', transmission_checks:true, finish_race_checks:true,
      finish_race_limit:100, finish_race_interval:5, overtake_checks:true, overtake_limit:1000,
      overtake_interval:1, lap_checks:true, lap_limit:500, lap_interval:1, scud_coin_percentage:40,
      coins_per_hint:2, death_link:false },
    casual: { goal:'win_count', wins_required:3, reverse_mode:'off', car_checks:'off',
      include_super_beginner:true, hidden_vehicles:false, randomize_transmission:false,
      starting_transmission:'automatic', transmission_checks:false, finish_race_checks:true,
      finish_race_limit:50, finish_race_interval:10, overtake_checks:false, overtake_limit:200,
      overtake_interval:2, lap_checks:false, lap_limit:50, lap_interval:2, scud_coin_percentage:25,
      coins_per_hint:2, death_link:false },
    challenge: { goal:'podium', podium_required:7, podium_position:2, reverse_mode:'per_course',
      car_checks:'per_course_and_car', include_super_beginner:true, hidden_vehicles:true,
      randomize_transmission:true, starting_transmission:'manual', transmission_checks:true,
      finish_race_checks:true, finish_race_limit:100, finish_race_interval:3,
      overtake_checks:true, overtake_limit:1000, overtake_interval:1, lap_checks:true,
      lap_limit:500, lap_interval:1, scud_coin_percentage:50, coins_per_hint:2, death_link:true },
    podium_top5: { goal:'podium', podium_required:5, podium_position:5, reverse_mode:'single_item',
      car_checks:'per_car', include_super_beginner:true, hidden_vehicles:true,
      randomize_transmission:true, starting_transmission:'automatic', transmission_checks:true,
      finish_race_checks:true, finish_race_limit:100, finish_race_interval:5,
      overtake_checks:true, overtake_limit:1000, overtake_interval:1, lap_checks:true,
      lap_limit:500, lap_interval:1, scud_coin_percentage:40, coins_per_hint:2, death_link:false },
  };
  const preset = document.createElement('label');
  preset.append('Configuration preset');
  const presetSelect = document.createElement('select');
  presetSelect.name = 'preset';
  presetSelect.add(new Option('Custom (keep current values)', 'custom'));
  presetSelect.add(new Option('Balanced', 'balanced'));
  presetSelect.add(new Option('Casual', 'casual'));
  presetSelect.add(new Option('Challenge', 'challenge'));
  presetSelect.add(new Option('Podium Top 5', 'podium_top5'));
  presetSelect.add(new Option('Trophy Hunt', 'trophy_hunt'));
  presetSelect.add(new Option('Grand Slam', 'grand_slam'));
  presetSelect.add(new Option('Final Boss', 'final_boss'));
  presetSelect.add(new Option('Check Percentage', 'check_percentage'));
  preset.append(presetSelect);
  form.querySelector('button').before(preset);
  presetSelect.addEventListener('change', () => {
    const values = presets[presetSelect.value];
    if (!values) return;
    for (const [name, value] of Object.entries(values)) {
      const field = form.elements.namedItem(name);
      if (!field) continue;
      if (field.type === 'checkbox') field.checked = !!value;
      else field.value = String(value);
    }
    filter();
  });
  const labels = { finish_race_interval:'Finish interval after 10', overtake_interval:'Interval in 20-car blocks',
    lap_interval:'Interval in 5-lap blocks', scud_coin_percentage:'Scud Coin chance (%)',
    podium_position:'Podium position (Top N)' };
  presets.trophy_hunt = { goal:'trophy_hunt', trophy_pieces_total:15, trophy_pieces_percentage:70,
    reverse_mode:'single_item', car_checks:'per_car', include_super_beginner:true, hidden_vehicles:true,
    randomize_transmission:true, starting_transmission:'automatic', transmission_checks:true,
    finish_race_checks:true, finish_race_limit:100, finish_race_interval:5, overtake_checks:true,
    overtake_limit:1000, overtake_interval:1, lap_checks:true, lap_limit:500, lap_interval:1,
    scud_coin_percentage:45, coins_per_hint:2, death_link:false };
  presets.grand_slam = { goal:'grand_slam', reverse_mode:'per_course', car_checks:'per_car',
    include_super_beginner:true, hidden_vehicles:true, randomize_transmission:true,
    starting_transmission:'manual', transmission_checks:true, finish_race_checks:true,
    finish_race_limit:100, finish_race_interval:5, overtake_checks:true, overtake_limit:1000,
    overtake_interval:1, lap_checks:true, lap_limit:500, lap_interval:1, scud_coin_percentage:40,
    coins_per_hint:2, death_link:false };
  presets.final_boss = { goal:'final_boss', final_boss_wins_required:5, reverse_mode:'per_course',
    car_checks:'per_car', include_super_beginner:true, hidden_vehicles:true,
    randomize_transmission:true, starting_transmission:'automatic', transmission_checks:true,
    finish_race_checks:true, finish_race_limit:100, finish_race_interval:5, overtake_checks:true,
    overtake_limit:1000, overtake_interval:1, lap_checks:true, lap_limit:500, lap_interval:1,
    scud_coin_percentage:40, coins_per_hint:2, death_link:true };
  presets.check_percentage = { goal:'check_percentage', check_percentage_required:70,
    reverse_mode:'single_item', car_checks:'per_car', include_super_beginner:true, hidden_vehicles:true,
    randomize_transmission:true, starting_transmission:'automatic', transmission_checks:true,
    finish_race_checks:true, finish_race_limit:100, finish_race_interval:5, overtake_checks:true,
    overtake_limit:1000, overtake_interval:1, lap_checks:true, lap_limit:500, lap_interval:1,
    scud_coin_percentage:40, coins_per_hint:2, death_link:false };
  const title = key => labels[key] || key.replaceAll('_',' ').replace(/^./, c => c.toUpperCase());
  const controls = [];
  for (const [heading, options] of Object.entries(groups)) {
    const section = document.createElement('fieldset');
    section.innerHTML = '<legend>' + heading + '</legend>';
    form.querySelector('button').before(section);
    for (const [name, spec] of Object.entries(options)) {
      const row = document.createElement('label');
      const toggle = typeof spec === 'boolean';
      const range = !toggle && typeof spec[0] === 'number';
      const field = document.createElement(toggle || range ? 'input' : 'select');
      field.name = name;
      if (toggle) { field.type = 'checkbox'; field.checked = spec; }
      else if (range) {
        field.type = 'number'; field.required = true;
        [field.value,field.min,field.max] = spec;
        if (spec[3]) field.dataset.goal = spec[3];
      } else for (const value of spec) field.add(new Option(title(value), value));
      row.append(title(name),field);
      section.append(row);
      controls.push(field);
    }
  }
  function filter() {
    const selectedGoal = form.elements.namedItem('goal')?.value || 'win_all_courses';
    for (const field of controls) {
      if (!field.dataset.goal) continue;
      field.disabled = field.dataset.goal !== selectedGoal;
      field.parentElement.hidden = field.disabled;
    }
  }
  form.onchange = filter;
  filter();
  form.onsubmit = event => {
    event.preventDefault();
    const slot = form.elements.namedItem('player').value.trim();
    const values = {};
    for (const f of controls) {
      if (f.disabled) continue;
      values[f.name] = f.type === 'checkbox' ? f.checked : f.type === 'number' ? Number(f.value) : f.value;
    }
    // Podium position is explicitly persisted, never inferred from the default.
    if (values.goal === 'podium' && !Object.prototype.hasOwnProperty.call(values, 'podium_position')) {
      values.podium_position = Number(form.elements.namedItem('podium_position')?.value) || 3;
    }
    const yaml = window.ScudAP.serializeYaml(slot, values);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([yaml], {type:'application/yaml'}));
    a.download = slot.replace(/[^\w-]/g,'_') + '.yaml';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
};
