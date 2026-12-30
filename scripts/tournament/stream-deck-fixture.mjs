import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';

export function fixtureOwner() {
  return {
    instanceId: crypto.randomUUID(),
    origin: 'https://overlay.test',
  };
}

export function fixtureObs() {
  const obs = new EventEmitter();
  obs.inputs = [
    { inputName: 'Turnier', inputUuid: 'input-1', url: 'https://overlay.test/tournament' },
    { inputName: 'Poll', inputUuid: 'input-2', url: 'https://overlay.test/poll' },
  ];
  obs.scene = 'Toasty des Jahres';
  obs.active = true;
  obs.live = true;
  obs.call = async (method, data) => {
    switch (method) {
      case 'GetInputList':
        assert.equal(data.inputKind, 'browser_source');
        return {
          inputs: obs.inputs.map(({ inputName, inputUuid }) => ({ inputName, inputUuid })),
        };
      case 'GetInputSettings':
        return {
          inputSettings: { url: obs.inputs.find(i => i.inputUuid === data.inputUuid).url },
        };
      case 'GetSourceActive':
        assert.equal(data.sourceUuid, obs.inputs[0].inputUuid);
        return { videoActive: obs.active };
      case 'GetStreamStatus':
        return { outputActive: obs.live };
      case 'GetCurrentProgramScene':
        return { sceneName: obs.scene };
      case 'CallVendorRequest':
        assert.equal(data.vendorName, 'obs-browser');
        assert.equal(data.requestType, 'emit_event');
        assert.equal(data.requestData.event_name, 'tournamentControl');
        obs.emit('browser', data.requestData.event_data);
        break;
      case 'BroadcastCustomEvent':
        obs.emit('CustomEvent', data.eventData);
        break;
      default:
        assert.fail(method);
    }
  };
  return obs;
}
