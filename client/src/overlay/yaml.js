'use strict';
// A static YAML template cannot react to edits. Build a fresh player file
// with just the goal-specific ranges that the selected goal consumes.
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
    'Multiworld': { scud_coin_percentage:[40,0,100], coins_per_hint:[2,1,5], death_link:false },
  };
  const labels = { finish_race_interval:'Finish interval after 10', overtake_interval:'Interval in 20-car blocks',
    lap_interval:'Interval in 5-lap blocks', scud_coin_percentage:'Scud Coin chance (%)' };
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
    for (const field of controls) {
      if (!field.dataset.goal) continue;
      field.disabled = field.dataset.goal !== form.elements.goal.value;
      field.parentElement.hidden = field.disabled;
    }
  }
  form.onchange = filter;
  filter();
  form.onsubmit = event => {
    event.preventDefault();
    const slot = form.elements.player.value.trim();
    const lines = ['name: ' + JSON.stringify(slot), 'game: Scud Race Plus', 'Scud Race Plus:'];
    for (const f of controls) {
      if (f.disabled) continue;
      const value = f.type === 'checkbox' ? f.checked : f.type === 'number' ? Number(f.value) : f.value;
      lines.push('  ' + f.name + ': ' + JSON.stringify(value));
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n') + '\n'], {type:'application/yaml'}));
    a.download = slot.replace(/[^\w-]/g,'_') + '.yaml';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
};
