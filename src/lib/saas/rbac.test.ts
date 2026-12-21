import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  DEFAULT_OPERATOR_PERMISSIONS,
  fallbackPermissionsForRole,
  isPermissionKey,
} from './permissions';
import { isBusinessAdminRole, isOperatorRole, toSaasRole } from './roles';
import { hasPermission, type SaasAuthContext } from './authz';

function makeCtx(overrides: Partial<SaasAuthContext> = {}): SaasAuthContext {
  return {
    supabase: {} as SaasAuthContext['supabase'],
    userId: 'user-1',
    accountId: 'acct-1',
    role: 'agent',
    account: { id: 'acct-1', name: 'Test Biz' },
    saasRole: 'operator',
    isSuperAdmin: false,
    permissions: ['contacts.view', 'messages.send'],
    accountStatus: 'active',
    memberActive: true,
    ...overrides,
  };
}

describe('SaaS 3-role RBAC model', () => {
  it('maps DB roles + super admin flag to exactly super_admin | admin | operator', () => {
    expect(toSaasRole('owner', false)).toBe('admin');
    expect(toSaasRole('admin', false)).toBe('admin');
    expect(toSaasRole('agent', false)).toBe('operator');
    expect(toSaasRole('viewer', false)).toBe('operator');
    expect(toSaasRole('viewer', true)).toBe('super_admin');
    expect(isBusinessAdminRole('owner')).toBe(true);
    expect(isBusinessAdminRole('admin')).toBe(true);
    expect(isBusinessAdminRole('agent')).toBe(false);
    expect(isOperatorRole('agent')).toBe(true);
    expect(isOperatorRole('viewer')).toBe(true);
  });

  it('includes all required feature modules in permission catalogue', () => {
    for (const key of [
      'contacts.view',
      'conversations.view',
      'messages.send',
      'campaigns.view',
      'automations.view',
      'flows.view',
      'flows.manage',
      'ai.view',
      'ai.manage',
      'templates.view',
      'templates.manage',
      'reports.view',
      'settings.view',
    ]) {
      expect(isPermissionKey(key)).toBe(true);
    }
  });

  it('never grants operators full admin permissions by default', () => {
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain('contacts.delete');
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain('campaigns.manage');
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain('automations.manage');
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain('flows.manage');
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain('ai.manage');
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain('templates.manage');
    expect(DEFAULT_OPERATOR_PERMISSIONS).not.toContain('settings.view');
    expect(fallbackPermissionsForRole('admin')).toEqual(ALL_PERMISSIONS);
    expect(fallbackPermissionsForRole('viewer')).not.toContain('messages.send');
  });

  it('enforces feature permissions strictly for operators while granting admins/super-admins', () => {
    const operator = makeCtx({ permissions: ['contacts.view', 'messages.send'] });
    expect(hasPermission(operator, 'contacts.view')).toBe(true);
    expect(hasPermission(operator, 'messages.send')).toBe(true);
    expect(hasPermission(operator, 'flows.manage')).toBe(false);
    expect(hasPermission(operator, 'campaigns.create')).toBe(false);
    expect(hasPermission(operator, 'ai.manage')).toBe(false);

    const admin = makeCtx({ role: 'admin', saasRole: 'admin', permissions: [] });
    expect(hasPermission(admin, 'flows.manage')).toBe(true);
    expect(hasPermission(admin, 'campaigns.create')).toBe(true);

    const superAdmin = makeCtx({
      role: 'viewer',
      saasRole: 'super_admin',
      isSuperAdmin: true,
      permissions: [],
    });
    expect(hasPermission(superAdmin, 'ai.manage')).toBe(true);
  });
});
