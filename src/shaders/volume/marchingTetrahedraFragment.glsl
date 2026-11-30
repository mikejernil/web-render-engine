in vec3 oNormal;
in vec3 oPosition;

uniform vec4 u_clippingPlane1;
uniform vec4 u_clippingPlane2;
uniform vec4 u_clippingPlane3;
uniform vec4 u_clippingPlane4;
uniform vec4 u_clippingPlane5;
uniform vec4 u_clippingPlane6;


layout(location = 0) out vec4 FragColor;

void main()
{
    float clip1 = dot(u_clippingPlane1.xyz,oPosition)+u_clippingPlane1.w;
    float clip2 = dot(u_clippingPlane2.xyz,oPosition)+u_clippingPlane2.w;
    float clip3 = dot(u_clippingPlane3.xyz,oPosition)+u_clippingPlane3.w;
    float clip4 = dot(u_clippingPlane4.xyz,oPosition)+u_clippingPlane4.w;
    float clip5 = dot(u_clippingPlane5.xyz,oPosition)+u_clippingPlane5.w;
    float clip6 = dot(u_clippingPlane6.xyz,oPosition)+u_clippingPlane6.w;

    if(clip1<0.0 || clip2 <0.0)
        discard;

    if(clip3<0.0 || clip4 <0.0)
        discard;

    if(clip5<0.0 || clip6 <0.0)
        discard;

    // coloured by the surface normal, same look as the desktop engine
    FragColor = vec4(oNormal, 1.0);
}
