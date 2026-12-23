/// <reference types="vite/client" />
/// <reference types="vite-plugin-glsl/ext" />
declare module 'daikon';

declare module 'openvdb' {
    export interface VdbVector3 {
        x: number;
        y: number;
        z: number;
    }

    export interface GridDescriptor {
        uniqueName: string;
        isSkipped: boolean;
        root?: unknown;
        isLevelSet(): boolean;
        isPointData(): boolean;
        evalActiveVoxelBoundingBox(): [VdbVector3, VdbVector3] | null;
        getValue(position: VdbVector3): unknown;
    }

    export interface OpenVDBReader {
        grids: Record<string, GridDescriptor>;
    }

    export function loadVDB(url: string): Promise<OpenVDBReader>;
}