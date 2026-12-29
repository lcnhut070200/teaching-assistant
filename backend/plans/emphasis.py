"""Match extracted cell text back to the font spans in one PDF lesson."""

from itertools import groupby


class Emphasis:
    def __init__(self, src, pages):
        chars = []
        self.styles = []
        for i in range(pages[0] - 1, pages[1]):
            for block in src[i].get_text("dict", flags=0)["blocks"]:
                for line in block.get("lines", []):
                    for span in line["spans"]:
                        value = "".join(span["text"].split())
                        chars.append(value)
                        self.styles.extend([span["flags"] & 18] * len(value))
        self.text = "".join(chars)

    def segments(self, value):
        # A table may interleave other columns in the PDF reading order.
        # Restart matching at the next word whenever a fragment ends.
        positions = [i for i, c in enumerate(value) if not c.isspace()]
        key = "".join(value.split())
        masks = [0] * len(value)
        start = 0
        while start < len(key):
            end = start + 1
            while end < len(key) and positions[end] == positions[end - 1] + 1:
                end += 1
            first = self.text.find(key[start:end])
            if first == -1:
                start = end
                continue
            best = 0
            while first != -1:
                n = end - start
                while (
                    start + n < len(key)
                    and first + n < len(self.text)
                    and key[start + n] == self.text[first + n]
                ):
                    n += 1
                if n > best:
                    offset, best = first, n
                if start + best == len(key):
                    break
                first = self.text.find(key[start:end], first + 1)
            for j in range(best):
                masks[positions[start + j]] = self.styles[offset + j]
            start += best
        for i in range(1, len(value)):
            if value[i].isspace():
                masks[i] = masks[i - 1]
        for mask, group in groupby(enumerate(value), key=lambda item: masks[item[0]]):
            yield "".join(c for _, c in group), mask
