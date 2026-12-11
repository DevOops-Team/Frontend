export interface IncidentPlacement {
 cluster:string; generation:number; sourceEventId:string;
 previousCluster?:string; previousNodes?:string[]; previousSourceEventId?:string;
 evidence:'node_name'; nodes:{name:string;relation:'same_node_name'|'different_node'|'unknown'}[];
}
export interface IncidentEvent {
 placement?:IncidentPlacement;
 raw?: unknown; initDetail?: unknown; initReason?: string; rawStatus?: string; rawSourceEventId?: string;
 initFailureCode?: string;
 vpnIncident?: boolean;
 topic:string; suggestedAction:string;
 id: string; type: string; time: string; jobId?: string; generation: number | null;
 cluster: string; node: string; source: string; class: string;
 origin: 'user' | 'platform' | 'injected' | 'unknown'; category: string;
 sourceEventId?: string; faultEventId?: string; dedupKey?: string;
 recoveryAction?: string; recoveryState?: string;
 currentRecoveryState?: string; currentRecoveryReason?: string; relatedRecoveryId?: string;
 recoveryId: string; phase: string; reason: string; message: string;
}

export const ORIGINS: Record<string,string> = { user:'사용자 거절', platform:'플랫폼', injected:'직접 주입', unknown:'미확정' };
