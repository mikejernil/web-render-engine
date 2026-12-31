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
// Store uploaded VDB sequence files
const localSequenceCache: Map<string, File[]> = new Map();

// Cache parsed frames for smooth playback
interface FrameCache {
    frameIndex: number;
    data: Uint8Array;
}
const frameDataCache: FrameCache[] = [];
const MAX_CACHED_FRAMES = 5;

export const storeLocalSequence = (key: string, files: File[]): void => {
    localSequenceCache.set(key, files);
};

export const getLocalSequenceFrame = (key: string, frameIndex: number): File | undefined => {
    const files = localSequenceCache.get(key);
    if (!files || frameIndex >= files.length) return undefined;
    return files[frameIndex];
};

export const getCachedFrame = (frameIndex: number): Uint8Array | null => {
    const cached = frameDataCache.find((f) => f.frameIndex === frameIndex);
    if (cached) {
        // Move to end so it stays in cache longer
        frameDataCache.splice(frameDataCache.indexOf(cached), 1);
        frameDataCache.push(cached);
        return cached.data;
    }
    return null;
};

export const cacheFrame = (frameIndex: number, data: Uint8Array): void => {
    // Remove if already cached
    const existing = frameDataCache.findIndex((f) => f.frameIndex === frameIndex);
    if (existing >= 0) {
        frameDataCache.splice(existing, 1);
    }

    frameDataCache.push({ frameIndex, data });

    // Drop oldest when full
    while (frameDataCache.length > MAX_CACHED_FRAMES) {
        frameDataCache.shift();
    }
};

export const clearFrameCache = (): void => {
    frameDataCache.length = 0;
};

export const isVdbFile = (path: string): boolean => path.toLowerCase().endsWith('.vdb');

export const detectSequencePattern = (url: string): { frameNumber: number; baseUrl: string; digitCount: number } | null => {
    const sequencePattern = /(.*)_(\d+)\.vdb$/i;
    const match = url.toLowerCase().match(sequencePattern);
    
    if (!match) return null;
    
    const baseUrl = match[1];
    const frameStr = match[2];
    const frameNumber = parseInt(frameStr, 10);
    const digitCount = frameStr.length;
    
    return { frameNumber, baseUrl, digitCount };
};

export const generateFrameUrl = (baseUrl: string, frameNumber: number, digitCount: number = 4): string => {
    const paddedFrame = String(frameNumber).padStart(digitCount, '0');
    return `${baseUrl}_${paddedFrame}.vdb`;
};

export const countSequenceFrames = async (baseUrl: string, digitCount: number = 4, maxFrames: number = 300): Promise<number> => {
    let frameCount = 0;
    
    for (let i = 0; i < maxFrames; i++) {
        const frameUrl = generateFrameUrl(baseUrl, i, digitCount);
        try {
            const response = await fetch(frameUrl);
            if (response.ok) {
                frameCount = i + 1;
            } else {
                break;
            }
        } catch (error) {
            break;
        }
    }
    
    return frameCount;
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
 * @param frameNumber Optional frame number for sequences (default 0 for single frame)
 * @returns Blob URL, cubic dimensions, and `uint8` format metadata.
 */
export const createVolumeFromVdbUrl = async (url: string, frameNumber: number = 0): Promise<VdbVolumeResult> => {
    const sequencePattern = detectSequencePattern(url);
    let finalUrl = url;
    
    if (frameNumber > 0 && sequencePattern) {
        finalUrl = generateFrameUrl(sequencePattern.baseUrl, frameNumber, sequencePattern.digitCount);
    }
    
    const reader = await loadVDB(finalUrl);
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
