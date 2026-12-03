import { FormaSession } from './engine.js';
import wasmBase64 from './wasm.generated.txt';

const bytes = Uint8Array.from(atob(wasmBase64), c => c.charCodeAt(0));
const wasm = WebAssembly.instantiate(bytes).then(({instance}) => instance.exports);
const encoder = new TextEncoder();
const decoder = new TextDecoder();

self.onmessage = async ({data}) => {
  try {
    const exports = await wasm;
    const engine = {
      exports,
      _withUtf8(value, func) {
        const input = encoder.encode(value ?? '');
        const ptr = exports.forma_alloc(input.length);
        try {
          new Uint8Array(exports.memory.buffer, ptr, input.length).set(input);
          return func(ptr, input.length);
        } finally { exports.forma_dealloc(ptr, input.length); }
      },
      _readResultBytes() {
        const result = new Uint8Array(exports.memory.buffer,
          exports.forma_result_ptr(), exports.forma_result_len()).slice();
        if (exports.forma_result_is_err()) throw new Error(decoder.decode(result));
        return result;
      },
      _readResultString() { return decoder.decode(this._readResultBytes()); }
    };
    const source = data.source;
    const session = new FormaSession(engine, exports.forma_session_new());
    try {
      let warning = false;
      try {
        session.eval(source);
      } catch (error) {
        // Only weaken topology checking after a diagnosed solid-invariant failure.
        if (!/invariant violation/i.test(String(error))) throw error;
        const observation = session.eval(source, {strict: false});
        if (!observation.parts || !Object.keys(observation.parts).length) throw error;
        warning = true;
      }
      const result = session.exportBytes('glb');
      if (result.byteLength > 48 * 1024 * 1024) throw new Error('Слишком большая 3D-модель');
      self.postMessage({model: result.buffer, warning}, [result.buffer]);
    } finally { session.free(); }
  } catch (error) {
    self.postMessage({error: String(error.message || error).slice(0, 480)});
  }
};
