/** @type {import('next').NextConfig} */
const nextConfig = {
  // Produces .next/standalone for the Docker runtime image.
  output: "standalone",
  reactCompiler: true,
};

export default nextConfig;
