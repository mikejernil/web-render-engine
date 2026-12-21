import { loadVDB, type GridDescriptor } from 'openvdb';

import { DataFormat, VolumeDimensions } from '../types';

const VDB_VOLUME_RESOLUTION = 128;
const MAX_UINT8_VALUE = 255;

export interface VdbVolumeResult {
    url: string;
    dimensions: VolumeDimensions;
    dataFormat: DataFormat;
}

export const isVdbFilePath = (path: string): boolean => path.toLowerCase().endsWith('.vdb');

export const isVdbResource = (pathOrUrl: string): boolean => {
    const pathWithoutQuery = pathOrUrl.toLowerCase().split('?')[0].split('#')[0];
    return isVdbFilePath(pathWithoutQuery);
};

const selectRenderableVdbGrid = (grids: Record<string, GridDescriptor>): GridDescriptor | null => {
    const volumeGrids = Object.values(grids).filter((grid) => !grid.isPointData());
    return (
        volumeGrids.find((grid) =>
            (grid.name ?? grid.uniqueName).toLowerCase().includes('density'),
        ) ??
        volumeGrids[0] ??
        null
    );
};

const sampleGridToNormalizedUint8Volume = (grid: GridDescriptor): Uint8Array => {
    const activeVoxelBox = grid.evalActiveVoxelBoundingBox();
    if (!activeVoxelBox) {
        throw new Error('No active voxels found in VDB grid.');
    }

    const { min, max } = activeVoxelBox;
    const spanX = max.x - min.x + 1;
    const spanY = max.y - min.y + 1;
    const spanZ = max.z - min.z + 1;
    const longestSpan = Math.max(spanX, spanY, spanZ, 1);

    const paddedOriginX = min.x - (longestSpan - spanX) * 0.5;
    const paddedOriginY = min.y - (longestSpan - spanY) * 0.5;
    const paddedOriginZ = min.z - (longestSpan - spanZ) * 0.5;

    const sliceArea = VDB_VOLUME_RESOLUTION * VDB_VOLUME_RESOLUTION;
    const totalVoxels = sliceArea * VDB_VOLUME_RESOLUTION;
    const sampledDensities = new Float32Array(totalVoxels);
    const isLevelSet = grid.isLevelSet();
    const voxelCoord = { x: 0, y: 0, z: 0 };

    let maxDensity = 0;

    for (let z = 0; z < VDB_VOLUME_RESOLUTION; z++) {
        const sourceZ = Math.round(
            paddedOriginZ + ((z + 0.5) * longestSpan) / VDB_VOLUME_RESOLUTION - 0.5,
        );
        if (sourceZ < min.z || sourceZ > max.z) continue;
        voxelCoord.z = sourceZ;

        for (let y = 0; y < VDB_VOLUME_RESOLUTION; y++) {
            const sourceY = Math.round(
                paddedOriginY + ((y + 0.5) * longestSpan) / VDB_VOLUME_RESOLUTION - 0.5,
            );
            if (sourceY < min.y || sourceY > max.y) continue;
            voxelCoord.y = sourceY;

            const rowOffset = y * VDB_VOLUME_RESOLUTION + z * sliceArea;

            for (let x = 0; x < VDB_VOLUME_RESOLUTION; x++) {
                const sourceX = Math.round(
                    paddedOriginX + ((x + 0.5) * longestSpan) / VDB_VOLUME_RESOLUTION - 0.5,
                );
                if (sourceX < min.x || sourceX > max.x) continue;
                voxelCoord.x = sourceX;

                const rawValue = grid.getValue(voxelCoord);
                if (typeof rawValue !== 'number') continue;

                // Level-set SDFs store negative values inside the shape and positive values outside.
                const density = isLevelSet ? Math.max(0, -rawValue) : Math.max(0, rawValue);
                sampledDensities[rowOffset + x] = density;
                if (density > maxDensity) maxDensity = density;
            }
        }
    }

    const normalizedVoxels = new Uint8Array(totalVoxels);
    if (maxDensity <= 0) return normalizedVoxels;

    const scaleToUint8 = MAX_UINT8_VALUE / maxDensity;
    for (let i = 0; i < totalVoxels; i++) {
        normalizedVoxels[i] = Math.round(sampledDensities[i] * scaleToUint8);
    }

    return normalizedVoxels;
};

export const createVolumeFromVdbUrl = async (url: string): Promise<VdbVolumeResult> => {
    const reader = await loadVDB(url);
    const grid = selectRenderableVdbGrid(reader.grids);
    if (!grid) {
        throw new Error('No renderable volume grid found in VDB file.');
    }

    const voxels = sampleGridToNormalizedUint8Volume(grid);
    return {
        url: URL.createObjectURL(new Blob([voxels as BlobPart])),
        dimensions: {
            x: VDB_VOLUME_RESOLUTION,
            y: VDB_VOLUME_RESOLUTION,
            z: VDB_VOLUME_RESOLUTION,
        },
        dataFormat: 'uint8',
    };
};

export const createVolumeFromVdbFile = async (file: File): Promise<VdbVolumeResult> => {
    const objectUrl = URL.createObjectURL(file);
    try {
        return await createVolumeFromVdbUrl(objectUrl);
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
};