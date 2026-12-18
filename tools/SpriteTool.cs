using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;

public static class SpriteTool
{
    static byte[] Load(string path, out int w, out int h)
    {
        using (var src = new Bitmap(path))
        {
            w = src.Width; h = src.Height;
            var bmp = new Bitmap(w, h, PixelFormat.Format32bppArgb);
            using (var g = Graphics.FromImage(bmp)) g.DrawImage(src, 0, 0, w, h);
            var data = bmp.LockBits(new Rectangle(0, 0, w, h), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            var buf = new byte[w * h * 4];
            Marshal.Copy(data.Scan0, buf, 0, buf.Length);
            bmp.UnlockBits(data);
            bmp.Dispose();
            return buf;
        }
    }

    // BGRA
    static int Dist(byte[] b, int i, int br, int bg, int bb)
    {
        int d0 = Math.Abs(b[i * 4 + 2] - br);
        int d1 = Math.Abs(b[i * 4 + 1] - bg);
        int d2 = Math.Abs(b[i * 4] - bb);
        return Math.Max(d0, Math.Max(d1, d2));
    }

    static void BgColor(byte[] b, int w, int h, out int r, out int g, out int bl)
    {
        // median of a band near the left/right edges
        var rs = new List<int>(); var gs = new List<int>(); var bs = new List<int>();
        for (int y = 0; y < h; y += 4)
            for (int x = 0; x < 12; x++)
            {
                foreach (int xx in new[] { x, w - 1 - x })
                {
                    int i = y * w + xx;
                    rs.Add(b[i * 4 + 2]); gs.Add(b[i * 4 + 1]); bs.Add(b[i * 4]);
                }
            }
        rs.Sort(); gs.Sort(); bs.Sort();
        r = rs[rs.Count / 2]; g = gs[gs.Count / 2]; bl = bs[bs.Count / 2];
    }

    // Foreground mask: everything not connected to the image border through
    // background-colored pixels, minus large enclosed background pockets.
    static bool[] Mask(byte[] b, int w, int h, int tol, int pocketTol, int pocketMin)
    {
        int br, bg, bb; BgColor(b, w, h, out br, out bg, out bb);
        int n = w * h;
        var isBg = new bool[n];
        for (int i = 0; i < n; i++) isBg[i] = Dist(b, i, br, bg, bb) <= tol;

        var outside = new bool[n];
        var stack = new Stack<int>();
        for (int x = 0; x < w; x++) { stack.Push(x); stack.Push((h - 1) * w + x); }
        for (int y = 0; y < h; y++) { stack.Push(y * w); stack.Push(y * w + w - 1); }
        while (stack.Count > 0)
        {
            int i = stack.Pop();
            if (outside[i] || !isBg[i]) continue;
            outside[i] = true;
            int x = i % w, y = i / w;
            if (x > 0) stack.Push(i - 1);
            if (x < w - 1) stack.Push(i + 1);
            if (y > 0) stack.Push(i - w);
            if (y < h - 1) stack.Push(i + w);
        }

        var fg = new bool[n];
        for (int i = 0; i < n; i++) fg[i] = !outside[i];

        // enclosed pockets of near-exact background
        var seen = new bool[n];
        var comp = new List<int>();
        for (int s = 0; s < n; s++)
        {
            if (seen[s] || !fg[s] || Dist(b, s, br, bg, bb) > pocketTol) continue;
            comp.Clear();
            stack.Push(s); seen[s] = true;
            while (stack.Count > 0)
            {
                int i = stack.Pop(); comp.Add(i);
                int x = i % w, y = i / w;
                int[] nb = { x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1 };
                foreach (int j in nb)
                {
                    if (j < 0 || seen[j] || !fg[j] || Dist(b, j, br, bg, bb) > pocketTol) continue;
                    seen[j] = true; stack.Push(j);
                }
            }
            if (comp.Count >= pocketMin) foreach (int i in comp) fg[i] = false;
        }
        return fg;
    }

    // Returns "x,y,w,h;..." of groups of foreground (merged within gap px)
    public static string Analyze(string path, int tol, int gap, int minArea)
    {
        int w, h; var b = Load(path, out w, out h);
        var fg = Mask(b, w, h, tol, 10, 400);
        int n = w * h;
        // coarse grid dilation for merging
        int cs = Math.Max(1, gap);
        int gw = (w + cs - 1) / cs, gh = (h + cs - 1) / cs;
        var cnt = new int[gw * gh];
        for (int i = 0; i < n; i++) if (fg[i]) cnt[(i / w / cs) * gw + (i % w) / cs]++;
        var occ = new bool[gw * gh];
        for (int i = 0; i < gw * gh; i++) occ[i] = cnt[i] >= 3;
        var lab = new int[gw * gh];
        for (int i = 0; i < lab.Length; i++) lab[i] = -1;
        var boxes = new List<int[]>();
        var st = new Stack<int>();
        for (int s = 0; s < gw * gh; s++)
        {
            if (!occ[s] || lab[s] >= 0) continue;
            int id = boxes.Count; var box = new[] { int.MaxValue, int.MaxValue, -1, -1, 0 };
            boxes.Add(box);
            st.Push(s); lab[s] = id;
            while (st.Count > 0)
            {
                int c = st.Pop();
                int cx = c % gw, cy = c / gw;
                box[0] = Math.Min(box[0], cx); box[1] = Math.Min(box[1], cy);
                box[2] = Math.Max(box[2], cx); box[3] = Math.Max(box[3], cy);
                box[4] += cnt[c];
                for (int dy = -1; dy <= 1; dy++)
                    for (int dx = -1; dx <= 1; dx++)
                    {
                        int nx = cx + dx, ny = cy + dy;
                        if (nx < 0 || ny < 0 || nx >= gw || ny >= gh) continue;
                        int j = ny * gw + nx;
                        if (!occ[j] || lab[j] >= 0) continue;
                        lab[j] = id; st.Push(j);
                    }
            }
        }
        var sb = new System.Text.StringBuilder();
        // tight boxes from pixels
        var tight = new int[boxes.Count][];
        for (int k = 0; k < boxes.Count; k++) tight[k] = new[] { int.MaxValue, int.MaxValue, -1, -1 };
        for (int i = 0; i < n; i++)
        {
            if (!fg[i]) continue;
            int x = i % w, y = i / w;
            int l = lab[(y / cs) * gw + x / cs];
            if (l < 0) continue;
            var t = tight[l];
            if (x < t[0]) t[0] = x; if (y < t[1]) t[1] = y; if (x > t[2]) t[2] = x; if (y > t[3]) t[3] = y;
        }
        for (int k = 0; k < boxes.Count; k++)
        {
            if (boxes[k][4] < minArea) continue;
            var t = tight[k];
            sb.AppendFormat("{0},{1},{2},{3},{4};", t[0], t[1], t[2] - t[0] + 1, t[3] - t[1] + 1, boxes[k][4]);
        }
        return sb.ToString();
    }

    // Crop a box, remove background, downscale by `scale` (area average,
    // premultiplied), hard alpha threshold, optional horizontal flip.
    public static void Export(string path, int bx, int by, int bw, int bh, double scale, string outPath, int tol)
    {
        int w, h; var b = Load(path, out w, out h);
        var fg = Mask(b, w, h, tol, 10, 400);
        int ow = Math.Max(1, (int)Math.Round(bw * scale));
        int oh = Math.Max(1, (int)Math.Round(bh * scale));
        var outBmp = new Bitmap(ow, oh, PixelFormat.Format32bppArgb);
        var data = outBmp.LockBits(new Rectangle(0, 0, ow, oh), ImageLockMode.WriteOnly, PixelFormat.Format32bppArgb);
        var ob = new byte[ow * oh * 4];
        double fx = (double)bw / ow, fy = (double)bh / oh;
        for (int oy = 0; oy < oh; oy++)
            for (int ox = 0; ox < ow; ox++)
            {
                int x0 = bx + (int)Math.Floor(ox * fx), x1 = bx + (int)Math.Ceiling((ox + 1) * fx);
                int y0 = by + (int)Math.Floor(oy * fy), y1 = by + (int)Math.Ceiling((oy + 1) * fy);
                // central sample region (avoid blending neighbouring pixel-art blocks)
                int ix0 = x0 + (x1 - x0) / 4, ix1 = x1 - (x1 - x0) / 4;
                int iy0 = y0 + (y1 - y0) / 4, iy1 = y1 - (y1 - y0) / 4;
                if (ix1 <= ix0) ix1 = ix0 + 1; if (iy1 <= iy0) iy1 = iy0 + 1;
                double sr = 0, sg = 0, sbb = 0, sa = 0; int total = 0;
                for (int y = iy0; y < iy1; y++)
                    for (int x = ix0; x < ix1; x++)
                    {
                        total++;
                        if (x < 0 || y < 0 || x >= w || y >= h) continue;
                        int i = y * w + x;
                        if (!fg[i]) continue;
                        sa += 1; sr += b[i * 4 + 2]; sg += b[i * 4 + 1]; sbb += b[i * 4];
                    }
                int o = (oy * ow + ox) * 4;
                if (total == 0 || sa / total < 0.5) { ob[o + 3] = 0; continue; }
                ob[o + 2] = (byte)(sr / sa); ob[o + 1] = (byte)(sg / sa); ob[o] = (byte)(sbb / sa); ob[o + 3] = 255;
            }
        Marshal.Copy(ob, 0, data.Scan0, ob.Length);
        outBmp.UnlockBits(data);
        outBmp.Save(outPath, ImageFormat.Png);
        outBmp.Dispose();
    }
}
