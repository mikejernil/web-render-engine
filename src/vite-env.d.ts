/// <reference types="vite/client" />
/// <reference types="vite-plugin-glsl/ext" />
declare module 'daikon';

declare module 'openvdb' {
    export interface VdbVector3 {
        x: number;
        y: number;
        z: number;
    }

    export interface VdbBox3 {
        min: VdbVector3;
        max: VdbVector3;
    }

    export interface GridDescriptor {
        name?: string;
        uniqueName: string;
        isLevelSet(): boolean;
        isPointData(): boolean;
        evalActiveVoxelBoundingBox(): VdbBox3 | null;
        getValue(position: VdbVector3): unknown;
    }

    export interface OpenVDBReader {
        grids: Record<string, GridDescriptor>;
    }

    export function loadVDB(url: string): Promise<OpenVDBReader>;
}