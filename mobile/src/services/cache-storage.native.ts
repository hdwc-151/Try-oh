import { Directory, File, Paths } from 'expo-file-system';

/**
 * Bộ nhớ đệm lớn (vd. kết quả gợi ý) lưu thành tệp trong thư mục cache của app.
 * SecureStore chỉ hợp với giá trị nhỏ (~2 KB) và chậm khi ghi dữ liệu lớn.
 */
const folder = () => new Directory(Paths.cache, 'fitsy-cache');
const fileFor = (key: string) => new File(folder(), encodeURIComponent(key) + '.json');

export const cacheStorage = {
  getItem: async (key: string) => {
    const file = fileFor(key);
    return file.exists ? file.text() : null;
  },
  setItem: async (key: string, value: string) => {
    const dir = folder();
    if (!dir.exists) dir.create({ intermediates: true });
    const file = fileFor(key);
    if (!file.exists) file.create();
    await file.write(value);
  },
  removeItem: async (key: string) => {
    const file = fileFor(key);
    if (file.exists) file.delete();
  },
};
