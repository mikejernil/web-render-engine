import daikon from 'daikon';

import { DataFormat, VolumeDimensions } from '../types';
import { DIMENSION, VOXEL_COUNT } from './constants';

const MAX_UINT8_VALUE = 255;
const CT_SCANNER_PADDING_CUTOFF = -1500;
const CT_AIR_CUTOFF_HU = -700;
const BACKGROUND_NOISE_FLOOR_RATIO = 0.08;
const SINGLE_SLICE_START_Z = 112;
const SINGLE_SLICE_END_Z = 144;

interface DecodedDicomSlice {
    width: number;
    height: number;
    frameCount: number;
    sliceOrder: number;
    windowCenter: number | null;
    windowWidth: number | null;
    pixels: Float32Array;
}

export interface DicomVolumeResult {
    url: string;
    dimensions: VolumeDimensions;
    dataFormat: DataFormat;
}

export const isDicomFilePath = (path: string): boolean => {
    const lowerPath = path.toLowerCase();
    return lowerPath.endsWith('.dcm') || lowerPath.endsWith('.dicom');
};

export const isDicomResource = (pathOrUrl: string): boolean => {
    const lower = pathOrUrl.toLowerCase();
    return (
        isDicomFilePath(lower) ||
        lower.endsWith('file_list.txt') ||
        lower.includes('requesttype=wado') ||
        lower.includes('/dicomweb/')
    );
};

const toValidNumberOrNull = (value: unknown): number | null => {
    const unwrapped = Array.isArray(value) ? value[0] : value;
    const parsed = Number(unwrapped);
    return Number.isFinite(parsed) && parsed !== 0 ? parsed : null;
};

const resolveSliceOrder = (image: any, fallbackIndex: number): number => {
    const imagePosition = image.getImagePosition();
    const patientPositionZ = Array.isArray(imagePosition) ? imagePosition[2] : NaN;
    const sliceLocation = image.getSliceLocation();
    const instanceNumber = image.getImageNumber();

    return [patientPositionZ, sliceLocation, instanceNumber, fallbackIndex].find(
        (candidate) => typeof candidate === 'number' && !Number.isNaN(candidate),
    );
};

const parseAndDecompressDicomSlice = (
    buffer: ArrayBuffer,
    fallbackIndex: number,
): DecodedDicomSlice | null => {
    try {
        const image = daikon.Series.parseImage(new DataView(buffer));
        if (!image || !image.hasPixelData()) return null;

        const rawInterpretedData = image.getInterpretedData();
        const pixels =
            rawInterpretedData instanceof Float32Array
                ? rawInterpretedData
                : new Float32Array(rawInterpretedData);

        return {
            width: image.getCols(),
            height: image.getRows(),
            frameCount: image.getNumberOfFrames() || 1,
            sliceOrder: resolveSliceOrder(image, fallbackIndex),
            windowCenter: toValidNumberOrNull(image.getWindowCenter()),
            windowWidth: toValidNumberOrNull(image.getWindowWidth()),
            pixels,
        };
    } catch {
        return null;
    }
};

const calculateMedicalWindowBounds = (slices: DecodedDicomSlice[]) => {
    let dataMin = Infinity;
    let dataMax = -Infinity;

    for (const slice of slices) {
        for (let i = 0; i < slice.pixels.length; i++) {
            const value = slice.pixels[i];
            if (value <= CT_SCANNER_PADDING_CUTOFF) continue;
            if (value < dataMin) dataMin = value;
            if (value > dataMax) dataMax = value;
        }
    }

    if (!Number.isFinite(dataMin) || !Number.isFinite(dataMax)) {
        return { minBound: 0, maxBound: 1 };
    }

    let minBound = dataMin;
    let maxBound = dataMax;
    const { windowCenter, windowWidth } = slices[0];

    if (windowCenter !== null && windowWidth !== null && windowWidth > 0) {
        const windowedMin = windowCenter - windowWidth / 2;
        const windowedMax = windowCenter + windowWidth / 2;
        if (windowedMin < dataMax && windowedMax > dataMin) {
            minBound = Math.max(dataMin, windowedMin);
            maxBound = Math.min(dataMax, windowedMax);
        }
    }

    const isCtScan = dataMin < -500;
    const transparentAirCutoff = isCtScan
        ? CT_AIR_CUTOFF_HU
        : minBound + (maxBound - minBound) * BACKGROUND_NOISE_FLOOR_RATIO;

    minBound = Math.max(minBound, transparentAirCutoff);
    return { minBound, maxBound: Math.max(maxBound, minBound + 1) };
};

const collectOrderedFrames = (
    slices: DecodedDicomSlice[],
    width: number,
    height: number,
): Float32Array[] => {
    const pixelsPerFrame = width * height;
    const frames: Float32Array[] = [];

    for (const slice of slices) {
        for (let frame = 0; frame < slice.frameCount; frame++) {
            const start = frame * pixelsPerFrame;
            if (start + pixelsPerFrame <= slice.pixels.length) {
                frames.push(slice.pixels.subarray(start, start + pixelsPerFrame));
            }
        }
    }

    return frames;
};

const resampleFrameTo256 = (
    framePixels: Float32Array,
    srcWidth: number,
    srcHeight: number,
    minBound: number,
    intensityRange: number,
): Uint8Array => {
    const resampledSlice = new Uint8Array(DIMENSION * DIMENSION);

    for (let y = 0; y < DIMENSION; y++) {
        const srcY = Math.min(
            srcHeight - 1,
            Math.floor(((DIMENSION - 1 - y) / DIMENSION) * srcHeight),
        );
        const srcRowOffset = srcY * srcWidth;
        const targetRowOffset = y * DIMENSION;

        for (let x = 0; x < DIMENSION; x++) {
            const srcX = Math.min(srcWidth - 1, Math.floor((x / DIMENSION) * srcWidth));
            const pixelValue = framePixels[srcRowOffset + srcX];

            if (pixelValue <= minBound) {
                resampledSlice[targetRowOffset + x] = 0;
            } else {
                const normalized = Math.min(1, (pixelValue - minBound) / intensityRange);
                resampledSlice[targetRowOffset + x] = Math.round(normalized * MAX_UINT8_VALUE);
            }
        }
    }

    return resampledSlice;
};

const buildCubicVolumeFromSlices = (slices: DecodedDicomSlice[]): Uint8Array => {
    const { width, height } = slices[0];
    const frames = collectOrderedFrames(slices, width, height);
    if (frames.length === 0) {
        throw new Error('DICOM pixel buffer did not match slice dimensions.');
    }

    const { minBound, maxBound } = calculateMedicalWindowBounds(slices);
    const intensityRange = maxBound - minBound || 1;

    const resampledFrames = frames.map((frame) =>
        resampleFrameTo256(frame, width, height, minBound, intensityRange),
    );

    const voxels = new Uint8Array(VOXEL_COUNT);
    const sliceArea = DIMENSION * DIMENSION;

    if (resampledFrames.length === 1) {
        for (let z = SINGLE_SLICE_START_Z; z < SINGLE_SLICE_END_Z; z++) {
            voxels.set(resampledFrames[0], z * sliceArea);
        }
        return voxels;
    }

    for (let z = 0; z < DIMENSION; z++) {
        const frameIndex = Math.min(
            resampledFrames.length - 1,
            Math.floor((z / DIMENSION) * resampledFrames.length),
        );
        voxels.set(resampledFrames[frameIndex], z * sliceArea);
    }

    return voxels;
};

export const createVolumeFromDicomBuffers = (buffers: ArrayBuffer[]): DicomVolumeResult => {
    const validSlices = buffers
        .map((buffer, index) => parseAndDecompressDicomSlice(buffer, index))
        .filter((slice): slice is DecodedDicomSlice => slice !== null)
        .sort((first, second) => first.sliceOrder - second.sliceOrder);

    if (validSlices.length === 0) {
        throw new Error('No valid DICOM image slices found.');
    }

    const { width, height } = validSlices[0];
    const matchingSeriesSlices = validSlices.filter(
        (slice) => slice.width === width && slice.height === height,
    );
    const voxels = buildCubicVolumeFromSlices(matchingSeriesSlices);

    return {
        url: URL.createObjectURL(new Blob([voxels as BlobPart])),
        dimensions: { x: DIMENSION, y: DIMENSION, z: DIMENSION },
        dataFormat: 'uint8',
    };
};

export const createVolumeFromDicomFiles = async (files: File[]): Promise<DicomVolumeResult> => {
    const buffers = await Promise.all(files.map((file) => file.arrayBuffer()));
    return createVolumeFromDicomBuffers(buffers);
};

const fetchMed3WebFolderBuffers = async (listUrl: string): Promise<ArrayBuffer[]> => {
    const baseFolderUrl = listUrl.replace(/\/file_list\.txt$/i, '');
    const listResponse = await fetch(listUrl);
    if (!listResponse.ok) {
        throw new Error(`Failed to load DICOM file list: ${listResponse.statusText}`);
    }

    const fileListText = await listResponse.text();
    const dicomFileNames = fileListText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => isDicomFilePath(line));

    return Promise.all(
        dicomFileNames.map(async (fileName) => {
            const response = await fetch(`${baseFolderUrl}/${fileName}`);
            return response.arrayBuffer();
        }),
    );
};

export const createVolumeFromDicomUrl = async (url: string): Promise<DicomVolumeResult> => {
    if (url.toLowerCase().endsWith('file_list.txt')) {
        const buffers = await fetchMed3WebFolderBuffers(url);
        return createVolumeFromDicomBuffers(buffers);
    }

    const response = await fetch(url);
    if (!response.ok) {
        throw new Error(`Failed to fetch DICOM resource: ${response.statusText}`);
    }
    const buffer = await response.arrayBuffer();
    return createVolumeFromDicomBuffers([buffer]);
};
