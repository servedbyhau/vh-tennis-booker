import type { Meta, StoryObj } from "@storybook/react-vite";
import { IconButton } from "./IconButton";

const meta = {
  title: "Actions/IconButton",
  component: IconButton,
  args: { icon: "edit", label: "Sửa", variant: "plain" },
  argTypes: { variant: { control: "inline-radio", options: ["plain", "solid", "danger"] } },
} satisfies Meta<typeof IconButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Plain: Story = {};
export const Solid: Story = { args: { icon: "add", label: "Thêm khách", variant: "solid" } };
export const Danger: Story = { args: { icon: "remove", label: "Xóa", variant: "danger" } };
export const Disabled: Story = { args: { isDisabled: true } };
