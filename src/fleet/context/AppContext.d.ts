import type { Context, ReactNode } from 'react';

export const AppContext: Context<Record<string, unknown> | null>;
export function FleetAdapterProvider(props: { children: ReactNode }): JSX.Element;
