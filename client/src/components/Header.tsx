
const Header = ({ title, subTitle }: HeaderProps) => {
    return (
        <div className="mb-8">
            <h1 className="text-2xl font-bold text-foreground">
                {title}
            </h1>

            <p className="text-sm text-muted-foreground mt-1">
                {subTitle}
            </p>
        </div>
    );
}

export default Header;
