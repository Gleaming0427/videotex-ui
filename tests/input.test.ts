import { describe, expect, it } from 'vitest';
import { VideotexInputDecoder, type VideotexInput } from '../src/core/input';
import { FUNCTION_KEYS, functionKeyBytes } from '../src/core/keys';
import { keyboardBytes } from '../src/core/videotex';

const chars = (inputs: VideotexInput[]) => inputs.map((input) => (input.type === 'char' ? input.char : `<${input.type}>`)).join('');

describe('VideotexInputDecoder', () => {
  it('reads letters, digits and signs', () => {
    expect(new VideotexInputDecoder().write('HELLO 3615?')).toEqual([...'HELLO 3615?'].map((char) => ({ type: 'char', char })));
  });

  it('reads the function keys: SEP then their code', () => {
    const input = new VideotexInputDecoder();
    for (const key of FUNCTION_KEYS) expect(input.write(functionKeyBytes(key))).toEqual([{ type: 'key', key }]);
  });

  it('reads an accent then its letter as one character (STUM 1B, part 2, ch. 3, §5.1)', () => {
    const input = new VideotexInputDecoder();
    expect(input.write('\x19\x42e\x19\x41a\x19\x43o\x19\x48u\x19\x4bc')).toEqual(
      [...'éàôüç'].map((char) => ({ type: 'char', char })),
    );
    // A letter with no accented form on a Minitel 1B comes alone, as the screen shows it.
    expect(input.write('\x19\x42B')).toEqual([{ type: 'char', char: 'B' }]);
  });

  it('reads the G2 symbols of the keyboard', () => {
    expect(chars(new VideotexInputDecoder().write('\x19\x23\x19\x27\x19\x2c\x19\x2e\x19\x2f\x19\x30\x19\x31\x19\x38\x19\x6a\x19\x7a\x19\x7b'))).toBe(
      '£§←→↓°±÷Œœß',
    );
  });

  it('gives back what keyboardBytes encodes', () => {
    const text = "Rendez-vous à 10h, café crème (½ prix?) — l'été: 3°C ± 2 £5 § œuvre";
    const expected = [...text.normalize('NFC')].filter((c) => !'½—'.includes(c)).join('');
    expect(chars(new VideotexInputDecoder().write(keyboardBytes(text)))).toBe(expected);
  });

  it('waits for the rest of a sequence cut between two messages', () => {
    const input = new VideotexInputDecoder();
    expect(input.write('\x19')).toEqual([]);
    expect(input.write('\x42')).toEqual([]);
    expect(input.write('eX\x13')).toEqual([
      { type: 'char', char: 'é' },
      { type: 'char', char: 'X' },
    ]);
    expect(input.write('\x41')).toEqual([{ type: 'key', key: 'send' }]);
  });

  it('reads the answers a Minitel owes the service', () => {
    const input = new VideotexInputDecoder();
    expect(input.write('\x01Cu<\x04')).toEqual([{ type: 'identity', identity: 'Cu<' }]);
    expect(input.write('\x1f\x4c\x43')).toEqual([{ type: 'cursor', row: 12, col: 2 }]);
  });

  it('passes other codes and sequences as they are', () => {
    const input = new VideotexInputDecoder();
    const controls = (data: string) => input.write(data).map((item) => (item.type === 'control' ? [...item.bytes] : item));
    expect(controls('\r')).toEqual([[0x0d]]);
    // Connexion/Fin, which goes to the modem.
    expect(controls('\x13\x49')).toEqual([[0x13, 0x49]]);
    // A PRO2 answer and a CSI sequence of an extended keyboard.
    expect(controls('\x1b\x3a\x73\x41\x1b[12C')).toEqual([
      [0x1b, 0x3a, 0x73, 0x41],
      [0x1b, 0x5b, 0x31, 0x32, 0x43],
    ]);
  });

  it('drops a parity bit', () => {
    expect(new VideotexInputDecoder().write(Uint8Array.of(0xc1))).toEqual([{ type: 'char', char: 'A' }]);
  });

  it('flushes an unfinished sequence as control bytes', () => {
    const input = new VideotexInputDecoder();
    input.write('\x13');
    expect(input.flush()).toEqual([{ type: 'control', bytes: Uint8Array.of(0x13) }]);
    expect(input.flush()).toEqual([]);
  });
});
