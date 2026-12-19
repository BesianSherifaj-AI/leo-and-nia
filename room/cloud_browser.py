"""Chromium settings for isolated physics, stereo and test renderers."""
import sys
def browser_args():
    base=['--enable-webgl','--ignore-gpu-blocklist','--disable-background-timer-throttling','--disable-renderer-backgrounding']
    if sys.platform.startswith('linux'):
        return base+['--enable-gpu','--use-angle=vulkan','--enable-features=Vulkan','--disable-vulkan-surface','--disable-software-rasterizer']
    return base+['--enable-unsafe-swiftshader','--use-angle=d3d11']
