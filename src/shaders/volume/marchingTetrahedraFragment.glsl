in vec3 oNormal;
in vec3 oPosition;

uniform vec3 u_clipMin;
uniform vec3 u_clipMax;



layout(location = 0) out vec4 FragColor;

void main()
{
    // coloured by the surface normal, same look as the desktop engine
    FragColor = vec4(oNormal, 1.0);

    vec3 dataPosition = oPosition;
    bool isClipped = dot(sign(dataPosition - u_clipMin), sign(u_clipMax - dataPosition)) < 3.0;
    
    if (isClipped)
        discard;

}
