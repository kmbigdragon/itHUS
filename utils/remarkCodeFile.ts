type MdNode = {
  type: string;
  meta?: string | null;
  data?: { hProperties?: Record<string, unknown> };
  children?: MdNode[];
};

/** Đọc tên file ở dòng mở khung code: ```python title="knn.py" → data-file="knn.py" */
export function remarkCodeFile() {
  return function walk(node: MdNode) {
    const file = node.type === "code" && node.meta?.match(/title="([^"]+)"/)?.[1];
    if (file) {
      node.data = {
        ...node.data,
        hProperties: { ...node.data?.hProperties, "data-file": file },
      };
    }
    node.children?.forEach(walk);
  };
}
