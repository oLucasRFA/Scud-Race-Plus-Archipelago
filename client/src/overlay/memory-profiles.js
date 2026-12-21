'use strict';
(() => {
  const AP = window.ScudAP;
  const game = AP && AP.game;
  if (!game || typeof game.normalizeAddresses !== 'function') return;

  const KEY = 'scudap.addressProfiles.v1';
  const LS = window.localStorage;
  const RESERVED_NAMES = new Set(['__proto__', 'prototype', 'constructor']);
  const clone = value => JSON.parse(JSON.stringify(value));
  const validName = name => typeof name === 'string' && name.trim().length > 0
    && name.length <= 40 && !/[\u0000-\u001f]/.test(name) && !RESERVED_NAMES.has(name);

  function normalizeProfileMap(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)
        || !Number.isInteger(Number(value.version)) || Number(value.version) < 1
        || Number(value.version) > 100 || !/^[a-f0-9]{7,40}$/i.test(String(value.gameRef || ''))
        || !value.fields || typeof value.fields !== 'object' || Array.isArray(value.fields)) {
      throw new Error('Profile must contain a game revision, map version and fields object.');
    }
    const map = game.normalizeAddresses(value);
    const fieldNames = [
      'courseCursor', 'carCursor', 'carVariant', 'transmissionCursor', 'selecting',
      'inRace', 'finishedFlag', 'finishPosition', 'currentPosition', 'overtakeCounter', 'currentLap',
    ];
    for (const [name, field] of Object.entries(value.fields)) {
      if (fieldNames.includes(name) && field !== null && !map.fields[name]) {
        throw new Error('Invalid memory field: ' + name);
      }
    }
    map.version = Number(value.version);
    map.gameRef = String(value.gameRef);
    return map;
  }

  function validateDocument(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value) || value.schema !== 1
        || !value.profiles || typeof value.profiles !== 'object' || Array.isArray(value.profiles)) {
      throw new Error('Unsupported memory profile document.');
    }
    const entries = Object.entries(value.profiles);
    if (entries.length > 20) throw new Error('A maximum of 20 memory profiles is supported.');
    const profiles = {};
    for (const [name, map] of entries) {
      if (!validName(name)) throw new Error('Invalid memory profile name.');
      profiles[name] = normalizeProfileMap(map);
    }
    const activeProfile = validName(value.activeProfile) && Object.prototype.hasOwnProperty.call(profiles, value.activeProfile)
      ? value.activeProfile : null;
    return { schema: 1, activeProfile, profiles };
  }

  function readDocument() {
    try {
      return validateDocument(JSON.parse(LS.getItem(KEY) || '{"schema":1,"activeProfile":null,"profiles":{}}'));
    } catch (error) {
      console.warn('[ScudAP] Ignoring invalid saved memory profiles:', error.message);
      return { schema: 1, activeProfile: null, profiles: {} };
    }
  }

  function writeDocument(value) {
    LS.setItem(KEY, JSON.stringify(value));
  }

  function isCompatible(map) {
    return !!map && !!game.addresses
      && map.gameRef === game.addresses.gameRef
      && Number(map.version) === Number(game.addresses.version);
  }

  game.validateAddressProfiles = validateDocument;
  game.exportAddressProfiles = () => clone(readDocument());
  game.getAddressProfiles = function () {
    const doc = readDocument();
    return Object.entries(doc.profiles).map(([name, map]) => ({
      name, gameRef: map.gameRef, version: map.version,
      compatible: isCompatible(map), active: name === game.activeAddressProfile,
    })).sort((a, b) => a.name.localeCompare(b.name));
  };

  const saveAddresses = game.saveAddresses.bind(game);
  game.saveAddresses = async function () {
    if (game.activeAddressProfile) {
      const doc = readDocument();
      if (doc.profiles[game.activeAddressProfile]) {
        doc.profiles[game.activeAddressProfile] = normalizeProfileMap(game.addresses);
        doc.activeProfile = game.activeAddressProfile;
        writeDocument(doc);
      }
    }
    await saveAddresses();
    if (game.activeAddressProfile) game.addressesSource = 'profile: ' + game.activeAddressProfile;
  };

  game.saveAddressProfile = async function (name) {
    if (!validName(name)) throw new Error('Enter a profile name of 1 to 40 characters.');
    name = name.trim();
    const doc = readDocument();
    if (!Object.prototype.hasOwnProperty.call(doc.profiles, name) && Object.keys(doc.profiles).length >= 20) {
      throw new Error('The limit is 20 saved memory profiles.');
    }
    doc.profiles[name] = normalizeProfileMap(game.addresses);
    doc.activeProfile = name;
    writeDocument(doc);
    game.activeAddressProfile = name;
    await game.saveAddresses();
    return game.getAddressProfiles();
  };

  game.useAddressProfile = async function (name) {
    if (game.race) throw new Error('Finish or leave the current race before switching memory profiles.');
    const doc = readDocument();
    const map = doc.profiles[name];
    if (!map) throw new Error('Memory profile not found.');
    if (!isCompatible(map)) throw new Error('This profile targets a different game revision or memory-map version.');
    game.addresses = game.normalizeAddresses(clone(map));
    game.activeAddressProfile = name;
    doc.activeProfile = name;
    writeDocument(doc);
    game.lastGuardsJson = '';
    await game.saveAddresses();
    return game.addresses;
  };

  game.deleteAddressProfile = async function (name) {
    const doc = readDocument();
    if (!Object.prototype.hasOwnProperty.call(doc.profiles, name)) return game.getAddressProfiles();
    delete doc.profiles[name];
    if (doc.activeProfile === name) doc.activeProfile = null;
    writeDocument(doc);
    if (game.activeAddressProfile === name) {
      game.activeAddressProfile = null;
      game.addressesSource = 'user (%APPDATA%)';
      game.lastGuardsJson = '';
      await saveAddresses();
    }
    return game.getAddressProfiles();
  };

  game.importAddressProfiles = async function (input) {
    const incoming = validateDocument(input);
    const current = readDocument();
    const profiles = { ...current.profiles, ...incoming.profiles };
    if (Object.keys(profiles).length > 20) throw new Error('Import would exceed the 20-profile limit.');
    const selected = incoming.activeProfile || current.activeProfile;
    const merged = {
      schema: 1,
      activeProfile: selected && Object.prototype.hasOwnProperty.call(profiles, selected) ? selected : null,
      profiles,
    };
    writeDocument(merged);
    if (merged.activeProfile && isCompatible(merged.profiles[merged.activeProfile])) {
      await game.useAddressProfile(merged.activeProfile);
    }
    return game.getAddressProfiles();
  };

  game.memoryProfilesReady = Promise.resolve(game.ready).then(() => {
    const doc = readDocument();
    const matching = Object.entries(doc.profiles).filter(([, map]) => isCompatible(map));
    const selected = matching.find(([name]) => name === doc.activeProfile) || matching[0];
    if (selected) {
      game.addresses = game.normalizeAddresses(clone(selected[1]));
      game.activeAddressProfile = selected[0];
      game.addressesSource = 'profile: ' + selected[0];
      if (doc.activeProfile !== selected[0]) {
        doc.activeProfile = selected[0];
        writeDocument(doc);
      }
      game.lastGuardsJson = '';
    } else {
      game.activeAddressProfile = null;
    }
    return game.addresses;
  }).catch(error => {
    console.error('[ScudAP] Memory profile initialization failed:', error);
    return game.addresses;
  });
})();
