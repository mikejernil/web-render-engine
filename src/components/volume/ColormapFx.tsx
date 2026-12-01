import { useEffect, useMemo, useRef } from 'react';

import * as THREE from 'three';

import { useFrame } from '@react-three/fiber';

import fragmentShader from '../../shaders/colormap/fragment.glsl';
import vertexShader from '../../shaders/3dtextureslicing/vertex.glsl';
import { RenderFxProps } from '../../types';
import {MAX_SLICE_VERTICES } from '../../utils/constants';
import { SliceVolume_ } from '../../utils/sliceVolume';
import { jet_values } from '../../utils/colormap';

let num_slices = 256;

const ColormapFx = ({ voxels,volumeSettings,volumeDimensions }: RenderFxProps) => {

    const meshRef = useRef<THREE.Mesh>(null);
    const cameraPosition = useMemo(() => new THREE.Vector3(), []);
    const dims = volumeDimensions || { x: 256, y: 256, z: 256 };

    const vTextureSlices = useMemo(() => {
        const slices = new Array(512 * 12);

        for (let i = 0; i < slices.length; i++) {
            slices[i] = new THREE.Vector3();
        }

        return slices;
    }, []);

    const viewDirection = new THREE.Vector3(1.0,1.0,1.0);
    const prevViewDirection = useMemo(() => new THREE.Vector3(), []);

    const texture = useMemo(() => {
        const result = new THREE.Data3DTexture(voxels as BufferSource,dims.x,dims.y,dims.z);
        result.format = THREE.RedFormat;
        result.minFilter = THREE.LinearFilter;
        result.magFilter = THREE.LinearFilter;
        result.needsUpdate = true;

        return result;
    }, [voxels]);

    const uniforms = useMemo(
        () => ({
            uVolumeTexture: { value: null as THREE.Data3DTexture | null },
            u_LevelOfDetail:{ value: null as THREE.DataTexture | null },
            u_clipMin: { value: new THREE.Vector3(0, 0, 0) },
            u_clipMax: { value: new THREE.Vector3(1, 1, 1) },
        }),
        [],
    );    

    
    const boundingBoxGeometry = useMemo(()=>
    {
        const geometry = new THREE.BufferGeometry();
        const positionVertexArray=new Float32Array(MAX_SLICE_VERTICES*3);

        const vao_BoundingBox = new THREE.BufferAttribute(
            positionVertexArray,3
        );

        vao_BoundingBox.setUsage(THREE.DynamicDrawUsage);

        geometry.setAttribute('position',vao_BoundingBox);
        geometry.setDrawRange(0,0);

        return (geometry);
    },[]);

    const colormapTexture = useMemo(() =>
    {
        let rows = 256;
        let cols = 4;
        let pDataArray = new Float32Array(rows * cols);
        let indices = new Array(9);

        for (let i = 0; i < 9; i++)
        {
            let index = i * 28;
            let offset = index *4;

            pDataArray[offset+0] = jet_values[i].x;
            pDataArray[offset+1] = jet_values[i].y;
            pDataArray[offset+2] = jet_values[i].z;
            pDataArray[offset+3] = jet_values[i].w;

            indices[i] = index;
        }

        for (let j = 0; j < 9 - 1; j++)
        {
            let start = indices[j];
            let end = indices[j+1];
            let dIndex = end-start;

            let dDataR = (pDataArray[end * 4+ 0] - pDataArray[start*4 +0]);
            let dDataG = (pDataArray[end * 4+ 1] - pDataArray[start*4 +1]);
            let dDataB = (pDataArray[end * 4+ 2] - pDataArray[start*4 +2]);
            let dDataA = (pDataArray[end * 4+ 3] - pDataArray[start*4 +3]);


            let dDataIncR = dDataR / (dIndex);
            let dDataIncG = dDataG / (dIndex);
            let dDataIncB = dDataB / (dIndex);
            let dDataIncA = dDataA / (dIndex);

            for (let i = start + 1; i < end; i++)
            {
                let offset = i*4;
                let previous = (i-1)*4;
                
                pDataArray[offset+0] = (pDataArray[previous+0] + dDataIncR);
                pDataArray[offset+1] = (pDataArray[previous+1] + dDataIncG);
                pDataArray[offset+2] = (pDataArray[previous+2] + dDataIncB);
                pDataArray[offset+3] = (pDataArray[previous+3] + dDataIncA);
            }
        }

        // const result = new THREE.DataTexture(pDataArray, dims.x, 1,THREE.RGBAFormat,THREE.FloatType);
        const result = new THREE.DataTexture(pDataArray as BufferSource,dims.x,1,THREE.RGBAFormat,THREE.FloatType);
        result.minFilter = THREE.LinearFilter;
        result.magFilter = THREE.LinearFilter;
        result.wrapS = THREE.ClampToEdgeWrapping;
        result.wrapT = THREE.ClampToEdgeWrapping;
        result.needsUpdate = true;

        return result;
    }, []);


    // Bind the texture to the shader, and free its GPU memory when it changes or on unmount.
    useEffect(() => {
        uniforms.uVolumeTexture.value = texture;
        uniforms.u_LevelOfDetail.value=colormapTexture;

        return () => {
            colormapTexture.dispose();
            texture.dispose();
            boundingBoxGeometry.dispose();
        };
    }, [texture, uniforms,boundingBoxGeometry]);

    useFrame(({ camera }) =>
    {
        const mesh = meshRef.current;
        camera.getWorldPosition(cameraPosition);
        mesh?.worldToLocal(cameraPosition);
        mesh?.updateMatrixWorld();
        camera.updateMatrix();
        viewDirection.copy(cameraPosition).normalize();

        if (viewDirection.distanceToSquared(prevViewDirection) > 1e-6)
        {
            prevViewDirection.copy(viewDirection);
            SliceVolume_(num_slices, viewDirection, boundingBoxGeometry, vTextureSlices);
        }

        if (volumeSettings)
        {
            const { faces } = volumeSettings;
            uniforms.u_clipMin.value.set(
                (faces.xMinusSideFace + 1) * 0.5,
                (faces.yMinusBottomFace + 1) * 0.5,
                (faces.zMinusBackFace + 1) * 0.5,
            );
            uniforms.u_clipMax.value.set(
                (faces.xPlusSideFace + 1) * 0.5,
                (faces.yPlusTopFace + 1) * 0.5,
                (faces.zPlusFrontFace + 1) * 0.5,
            );
        }        
    });

    return (
        <mesh ref={meshRef}
        geometry= {boundingBoxGeometry} 
        >
            <shaderMaterial
                depthWrite={false}
                uniforms={uniforms}
                vertexShader={vertexShader}
                fragmentShader={fragmentShader}
                glslVersion={THREE.GLSL3}
                transparent
                side={THREE.FrontSide}
            />
        </mesh>
    );
};

export default ColormapFx;

