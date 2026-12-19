import { Check, Column, Entity, OneToMany, OneToOne, Unique } from 'typeorm';
import type { Relation } from 'typeorm';
import { PlatformRole, UserStatus } from '../constants/index.js';
import { BaseModel } from './base.entity.js';
import { TenantMembership } from './tenant-membership.entity.js';
import { AuthSession } from './auth-session.entity.js';

@Entity('users')
// A plain unique constraint also covers soft-deleted rows, so an email stays
// reserved after its user is soft-deleted.
@Unique('uq_users_email', ['email'])
// Emails are stored normalized (trimmed, lowercase). This check makes the
// database reject non-normalized values, which turns the case-sensitive
// unique constraint above into a case-insensitive one in practice.
@Check('chk_users_email_normalized', `"email" = lower(btrim("email"))`)
export class User extends BaseModel {
  @Column({ name: 'first_name', type: 'varchar', length: 100 })
  firstName!: string;

  @Column({ name: 'last_name', type: 'varchar', length: 100 })
  lastName!: string;

  @Column({ type: 'varchar', length: 254 })
  email!: string;

  // Excluded from default selections, including when a user is loaded through
  // a relation. Load it explicitly with addSelect when verifying a password.
  @Column({ name: 'password_hash', type: 'text', select: false })
  passwordHash!: string;

  @Column({
    type: 'enum',
    enum: UserStatus,
    default: UserStatus.ACTIVE,
  })
  status!: UserStatus;

  @OneToOne(() => TenantMembership, (membership) => membership.user)
  membership?: Relation<TenantMembership> | null;

  @Column({
    name: 'platform_role',
    type: 'enum',
    enum: PlatformRole,
    default: PlatformRole.NONE,
  })
  platformRole!: PlatformRole;

  @OneToMany(() => AuthSession, (session) => session.user)
  sessions?: Relation<AuthSession[]>;
}
