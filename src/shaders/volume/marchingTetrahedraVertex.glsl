out vec3 oNormal;
out vec3 oPosition;
void main()
{
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    oNormal = normal;
    oPosition = position + vec3(0.5);
}

