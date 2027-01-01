import fs from 'node:fs';
import path from 'node:path';

// A read failure must never produce a writable seed snapshot.
export function createJsonStore<T>(file: string, seed: () => T, validate: (value: unknown) => value is T) {
  function read(): T {
    let raw: string;
    try {
      raw = fs.readFileSync(file, 'utf8');
    } catch (error: any) {
      if (error.code !== 'ENOENT') throw new Error('Database unreadable; no data was reset.');
      const initial = seed();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // Exclusive creation: never overwrite a file that appeared since the read.
      try {
        fs.writeFileSync(file, JSON.stringify(initial, null, 2), { flag: 'wx' });
      } catch (error: any) {
        if (error.code === 'EEXIST') return read();
        throw error;
      }
      return initial;
    }
    try {
      const value: unknown = JSON.parse(raw);
      if (!validate(value)) throw new Error('Invalid database shape');
      return value;
    } catch {
      throw new Error('Database corrupt or invalid; no data was reset.');
    }
  }
  function write(value: T) {
    // Refuse mutation if the existing file became unreadable/corrupt.
    read();
    if (!validate(value)) throw new Error('Refusing invalid database write.');
    const temporary = `${file}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(value, null, 2));
    fs.renameSync(temporary, file);
  }
  return { read, write };
}
