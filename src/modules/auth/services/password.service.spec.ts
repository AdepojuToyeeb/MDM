import { describe, expect, it } from 'vitest';
import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();
  const password = 'example-test-password-only';

  it('should hash a password', async () => {
    const hash = await service.hash(password);

    expect(hash).not.toBe(password);
    expect(hash).toMatch(/^\$argon2id\$/);
  });

  it('should verify a correct password', async () => {
    const hash = await service.hash(password);

    expect(await service.verify(password, hash)).toBe(true);
  });

  it('should reject an incorrect password', async () => {
    const hash = await service.hash(password);

    expect(
      await service.verify('incorrect-password', hash),
    ).toBe(false);
  });

  it('should generate different hashes for identical passwords', async () => {
    const firstHash = await service.hash(password);
    const secondHash = await service.hash(password);

    expect(firstHash).not.toBe(secondHash);
  });
});