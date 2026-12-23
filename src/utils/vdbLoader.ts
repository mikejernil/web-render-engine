import { loadVDB, type GridDescriptor } from 'openvdb';

import { DataFormat, VolumeDimensions } from '../types';

const VDB_VOLUME_RESOLUTION = 128;
const MAX_UINT8_VALUE = 255;

/** Normalized volume output ready for the viewer. */
export interface VdbVolumeResult {
    url: string;
    dimensions: VolumeDimensions;
    dataFormat: DataFormat;
}

/** Checks whether a file path ends with `.vdb`. */
export const isVdbFilePath = (path: string): boolean => path.toLowerCase().endsWith('.vdb');

/** Checks whether a path or URL points to a `.vdb` resource, ignoring query/hash params. */
export const isVdbResource = (pathOrUrl: string): boolean => {
    const pathWithoutQuery = pathOrUrl.toLowerCase().split('?')[0].split('#')[0];
    return isVdbFilePath(pathWithoutQuery);
};

/** Picks the `density` grid if present, otherwise the first renderable volume grid. */
const selectRenderableVdbGrid = (grids: Record<string, GridDescriptor>): GridDescriptor | null => {
    const volumeGrids = Object.values(grids).filter(
        (grid) => !grid.isPointData() && !grid.isSkipped && Boolean(grid.root),
    );
    return (
        volumeGrids.find((grid) => grid.uniqueName.toLowerCase().includes('density')) ??
        volumeGrids[0] ??
        null
    );
};

/**
 * Samples a sparse VDB grid into a centered cubic uint8 volume.
 * @param grid Parsed OpenVDB grid descriptor.
 * @returns Normalized voxel array of size `VDB_VOLUME_RESOLUTION^3`, x running fastest.
 */
const sampleGridToNormalizedUint8Volume = (grid: GridDescriptor): Uint8Array => {
    const activeVoxelBox = grid.evalActiveVoxelBoundingBox();
    if (!activeVoxelBox) {
        throw new Error('No active voxels found in VDB grid.');
    }

    // openvdb returns the index bounding box as a [min, max] tuple.
    const [min, max] = activeVoxelBox;
    const spanX = max.x - min.x + 1;
    const spanY = max.y - min.y + 1;
    const spanZ = max.z - min.z + 1;
    const longestSpan = Math.max(spanX, spanY, spanZ, 1);

    // Pad to a cube so non-cubic VDBs do not stretch inside the unit box.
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
        // Sample voxel centers (same atlas mapping used by @pmndrs/vdb).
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

                // Level-set SDFs store negative values inside and positive values outside.
                const density = isLevelSet ? Math.max(0, -rawValue) : Math.max(0, rawValue);
                sampledDensities[rowOffset + x] = density;
                if (density > maxDensity) maxDensity = density;
            }
        }
    }

    const normalizedVoxels = new Uint8Array(totalVoxels);
    // Skip rescaling when the grid contains no positive density.
    if (maxDensity <= 0) return normalizedVoxels;

    const scaleToUint8 = MAX_UINT8_VALUE / maxDensity;
    for (let i = 0; i < totalVoxels; i++) {
        normalizedVoxels[i] = Math.round(sampledDensities[i] * scaleToUint8);
    }

    return normalizedVoxels;
};

/**
 * Loads a `.vdb` URL and converts its primary grid to a blob-backed uint8 volume.
 * @param url Direct URL or object URL to the `.vdb` file.
 * @returns Blob URL, cubic dimensions, and `uint8` format metadata.
 */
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

/**
 * Parses a local `.vdb` File into a blob-backed uint8 volume.
 * @param file Uploaded `.vdb` file.
 * @returns Blob URL, cubic dimensions, and `uint8` format metadata.
 */
export const createVolumeFromVdbFile = async (file: File): Promise<VdbVolumeResult> => {
    // Temporary URL only needed while loadVDB reads the local file.
    const objectUrl = URL.createObjectURL(file);
    try {
        return await createVolumeFromVdbUrl(objectUrl);
    } finally {
        URL.revokeObjectURL(objectUrl);
    }
};