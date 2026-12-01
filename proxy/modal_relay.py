# Panno relay for Replicate. Replicate's API sends no CORS headers, so a static page can't call it.
# This relay only forwards to api.replicate.com, replicate.delivery and fal's model list.
# It stores nothing: the token comes from the browser on each request and is passed straight through.
#   modal deploy proxy/modal_relay.py   ->  paste the printed https://…modal.run URL into Panno > Settings > Replicate relay
import re
import modal

app = modal.App("panno-relay")
image = modal.Image.debian_slim().pip_install("fastapi[standard]", "httpx")

ORIGINS = {"https://harwasch.github.io", "http://localhost:8000", "http://127.0.0.1:8000", "null"}
FILE_HOST = re.compile(r"^https://([a-z0-9-]+\.)*replicate\.delivery/|^https://api\.replicate\.com/v1/files/")
PASS = ("authorization", "content-type", "prefer")


@app.function(image=image, timeout=180)
@modal.concurrent(max_inputs=50)
@modal.asgi_app()
def web():
    import httpx
    from fastapi import FastAPI, Request, Response

    api = FastAPI()
    client = httpx.AsyncClient(timeout=120, follow_redirects=True)

    def cors(req, resp):
        o = req.headers.get("origin", "")
        if o in ORIGINS:
            resp.headers.update({
                "Access-Control-Allow-Origin": o,
                "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
                "Access-Control-Allow-Headers": "Authorization,Content-Type,Prefer",
                "Access-Control-Max-Age": "86400",
                "Vary": "Origin",
            })
        return resp

    async def forward(req, url, body=None):
        h = {k: v for k, v in req.headers.items() if k.lower() in PASS}
        r = await client.request(req.method, url, headers=h, content=body)
        keep = {k: v for k, v in r.headers.items() if k.lower() in ("content-type", "content-length")}
        return cors(req, Response(r.content, status_code=r.status_code, headers=keep))

    @api.options("/{rest:path}")
    async def pre(req: Request, rest: str):
        return cors(req, Response(status_code=204))

    @api.api_route("/v1/{rest:path}", methods=["GET", "POST"])
    async def rep(req: Request, rest: str):
        q = ("?" + req.url.query) if req.url.query else ""
        return await forward(req, f"https://api.replicate.com/v1/{rest}{q}", await req.body())

    @api.get("/dl")
    async def dl(req: Request, u: str):
        if not FILE_HOST.match(u):
            return cors(req, Response("not allowed", status_code=400))
        return await forward(req, u)

    @api.get("/fal/v1/models")
    async def fal_models(req: Request):
        return await forward(req, "https://api.fal.ai/v1/models?" + req.url.query)

    return api
