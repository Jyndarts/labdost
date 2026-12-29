/**
 * The permission catalog. A role is just a list of these keys.
 * Keys for later slices are listed now so starter roles are complete from day one.
 */
export const PERMISSIONS = {
  // Slice 0: administration
  'branches.manage': 'Create and edit branches (collection centers)',
  'users.manage': 'Create, edit and deactivate staff logins',
  'roles.manage': 'Create and edit roles',
  'audit.view': 'See the history log',
  'subscription.manage': 'See the plan, buy plans and top-ups',
  'settings.manage': 'Lab settings and print settings',
  // Slice 1: catalog
  'tests.manage': 'Create and edit tests, profiles, medicines',
  'tests.change_price': 'Change test prices',
  // Slice 2: reception
  'invoices.create': 'Create invoices',
  'invoices.edit': 'Edit invoices',
  'invoices.delete': 'Delete invoices',
  'invoices.edit_price': 'Change a test price on an invoice',
  'payments.receive': 'Receive payments',
  'payments.delete': 'Delete payments',
  'patients.view': 'View patients',
  // Slice 3: lab bench
  'samples.manage': 'Receive and reject samples',
  'results.enter': 'Enter results',
  'results.approve': 'Approve reports',
  'reports.print': 'Print reports',
  // Slice 4-5: delivery and money
  'reports.send': 'Send reports and notifications',
  'referrals.manage': 'Referrals and rate lists',
  'finance.manage': 'Expenses and ledgers',
  'analytics.view': 'Money and performance reports, dashboard',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];
export const isPermission = (p: string): p is Permission => p in PERMISSIONS;

/** Ready-made roles every new lab gets (the owner can edit all but Owner). */
export const STARTER_ROLES: { name: string; permissions: Permission[] }[] = [
  { name: 'Owner', permissions: ALL_PERMISSIONS },
  { name: 'Receptionist', permissions: ['invoices.create', 'payments.receive', 'patients.view', 'reports.print', 'reports.send'] },
  { name: 'Technician', permissions: ['patients.view', 'samples.manage', 'results.enter', 'reports.print'] },
  { name: 'Pathologist', permissions: ['patients.view', 'samples.manage', 'results.enter', 'results.approve', 'reports.print', 'reports.send'] },
  { name: 'Accountant', permissions: ['patients.view', 'payments.receive', 'finance.manage', 'analytics.view', 'audit.view'] },
];
