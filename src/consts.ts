// 站点全局信息：改站名、副标题、昵称、导航都在这里
export const SITE = {
  title: "星湖手记",
  subtitle: "记录此刻，寄给未来",
  description: "一个记录生活、想法与作品的个人博客。",
  author: "玲",
  // 游戏《星湖来信》的在线地址（作品页「在线试玩」外链用）
  gameLink: "https://starlake-letter.app.workbuddy.host/?sharecode=BC6PTTLB4O",
  nav: [
    { href: "/", label: "首页" },
    { href: "/blog/", label: "文章" },
    { href: "/works/", label: "作品" },
    { href: "/about/", label: "关于" },
  ],
};

// 站内链接自动带上部署子路径：
// 根域名部署（如 <用户名>.github.io）时 BASE 为 "/"；项目站点会自动变成 "/仓库名/"。
export const BASE = import.meta.env.BASE_URL;
export const url = (path = "/") => (path === "/" ? BASE : BASE + path.replace(/^\//, ""));
