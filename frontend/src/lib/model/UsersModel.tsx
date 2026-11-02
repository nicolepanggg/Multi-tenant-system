import apiClient from '@/lib/Client';


export const postLogin = async (schoolCode: string, username: string, password: string) => {
    try {
        const inputData = {
            "schoolCode": schoolCode,
            "strn": username,
            "password": password,
        }
        const response = await apiClient.post('login', inputData);
        return response.data;
    } catch (error: any) {
        console.error("Login error", error);
        if (error.response && error.response.data && error.response.data.message) {
            throw new Error(error.response.data.message);
        }
        throw new Error('登入失敗，請稍後再試');
    }
}
