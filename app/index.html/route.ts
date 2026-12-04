export function GET(request: Request) {
  const url = new URL(request.url);
  url.pathname = "/dashboard-monitoring.html";
  return Response.redirect(url, 307);
}
