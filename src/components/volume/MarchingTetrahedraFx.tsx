import { useEffect, useMemo } from 'react';

import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

import marchingTetrahedraFragment from '../../shaders/volume/marchingTetrahedraFragment.glsl';
import marchingTetrahedraVertex from '../../shaders/volume/marchingTetrahedraVertex.glsl';
import { RenderFxProps } from '../../types';
import { marchTetrahedra } from '../../utils/marchTetrahedra';


/** Draws the volume's iso-surface as a marching tetrahedra mesh. */
const MarchingTetrahedraFx = ({
    voxels,
    volumeSettings,
    volumeDimensions,
    wireframe = false,
    isoValue = 100,
}: RenderFxProps) => {
    const surface = useMemo(() => {
        const { positions, normals } = marchTetrahedra(voxels, isoValue, volumeDimensions);
        return new THREE.BufferGeometry()
            .setAttribute('position', new THREE.BufferAttribute(positions, 3))
            .setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    }, [voxels, isoValue, volumeDimensions]);

    const uniforms = useMemo(
        () => ({
            u_clipMin: { value: new THREE.Vector3(-0.5, -0.5, -0.5) },
            u_clipMax: { value: new THREE.Vector3(0.5, 0.5, 0.5) },
        }),
        [],
    );

    // Cleanup geometry on unmount or update
    useEffect(() => () => surface.dispose(), [surface]);

    useFrame(()=>
    {
        if(volumeSettings)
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
    }
    );

    return (
        <mesh geometry={surface}>
            {/* triangle winding isn't consistent, so draw both faces */}
            <shaderMaterial
                vertexShader={marchingTetrahedraVertex}
                fragmentShader={marchingTetrahedraFragment}
                uniforms={uniforms}
                glslVersion={THREE.GLSL3}
                side={THREE.DoubleSide}
                wireframe={wireframe}
            />
        </mesh>
    );
};

export default MarchingTetrahedraFx;