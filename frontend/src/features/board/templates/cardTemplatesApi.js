import { axiosInstance } from '../../../lib/axios'

// Card templates live on the board and are read when someone wants to use one.

export const fetchCardTemplates = async (boardId) => (await axiosInstance.get(`/board/boards/${boardId}/card-templates`)).data

export const saveCardTemplate = async (boardId, taskId, name) =>
	(await axiosInstance.post(`/board/boards/${boardId}/card-templates`, { taskId, name })).data

export const deleteCardTemplate = async (boardId, templateId) =>
	(await axiosInstance.delete(`/board/boards/${boardId}/card-templates/${templateId}`)).data
