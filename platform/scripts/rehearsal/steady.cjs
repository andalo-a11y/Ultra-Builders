// steady(page): sign-in moves the page on by itself; a test's own page.goto at that very moment can cancel it
// (net::ERR_ABORTED). Let the page settle and go again, at most twice. Every other error still fails the test.
module.exports = (p) => {
  const goto = p.goto.bind(p);
  p.goto = async (url, opts) => {
    for (let i = 0; ; i++) try { return await goto(url, opts); } catch (e) {
      if (i >= 2 || !/ERR_ABORTED|interrupted by another navigation/.test(e.message)) throw e;
      console.log("(went again: the page was still moving on)"); await p.waitForLoadState("load").catch(() => {}); await new Promise((r) => setTimeout(r, 500));
    }
  };
  return p;
};
