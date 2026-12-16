"""The MCP server's tools, called directly and over a real MCP client session."""
import asyncio
import sys
from pathlib import Path

from app import weather

weather.forecast = lambda place, when=None, lat=None, lon=None: {"place": place, "date": "x", "temp_max_c": 10.0, "temp_min_c": 4.0,
                                             "precip_prob": 10, "wind_kmh": 10, "uv": 2, "summary": "cloudy", "sunny": False}
import mcp_server  # noqa: E402


def test_tools_directly():
    assert len(mcp_server.list_closet("shoes")) == 2
    assert mcp_server.search_closet("waterproof jacket for rain", 3)[0]["name"] == "Olive rain jacket"
    assert len(mcp_server.upcoming_events(30)) >= 3
    r = mcp_server.suggest_outfit("What should I wear to my job interview?")
    assert r["outfits"] and r["dress_code"] == "business casual"


def test_over_stdio():
    from mcp.client.session import ClientSession
    from mcp.client.stdio import StdioServerParameters, stdio_client

    async def run():
        params = StdioServerParameters(command=sys.executable, args=[str(Path(mcp_server.__file__))],
                                       env={"MONGODB_URI": "memory", "GEMINI_API_KEY": ""}, cwd=str(Path(mcp_server.__file__).parent))
        async with stdio_client(params) as (r, w):
            async with ClientSession(r, w) as s:
                await s.initialize()
                tools = {t.name for t in (await s.list_tools()).tools}
                res = await s.call_tool("list_closet", {"category": "bottom"})
                return tools, res
    tools, res = asyncio.run(run())
    assert {"list_closet", "search_closet", "upcoming_events", "get_weather", "suggest_outfit"} <= tools
    assert "Beige chinos" in str(res)
