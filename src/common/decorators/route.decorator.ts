import { SetMetadata } from '@nestjs/common';

export const ROUTE_ACCESS_KEY = 'route-access';

export enum RouteAccess {
  AGENT_SUBMISSION = 'AGENT_SUBMISSION',
  AGENT_CHALLENGE = 'AGENT_CHALLENGE',
  AGENT_VERIFICATION = 'AGENT_VERIFICATION',
  AGENT_SESSION = 'AGENT_SESSION',
  PUBLIC = 'PUBLIC',
  AUTHENTICATED = 'AUTHENTICATED',
  SYSTEM_ONLY = 'SYSTEM_ONLY',
  PERMISSIONS = 'PERMISSIONS',
  GLOBAL_CAPABLE_READ = 'GLOBAL_CAPABLE_READ',
  PERMISSION_CATALOGUE = 'PERMISSION_CATALOGUE',
}
export const Public = () => SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.PUBLIC);

export const Authenticated = () =>
  SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.AUTHENTICATED);

export const SystemOnly = () =>
  SetMetadata(ROUTE_ACCESS_KEY, RouteAccess.SYSTEM_ONLY);

export const agentModes = [
  RouteAccess.AGENT_SUBMISSION,
  RouteAccess.AGENT_CHALLENGE,
  RouteAccess.AGENT_VERIFICATION,
  RouteAccess.AGENT_SESSION,
] as const;
export type AgentMode = (typeof agentModes)[number];
export function isAgentMode(access: RouteAccess): access is AgentMode {
  return agentModes.some((mode) => mode === access);
}
export const AgentAccess = (mode: AgentMode) =>
  SetMetadata(ROUTE_ACCESS_KEY, mode);
